create table public.workflow_review_enquiries (
  id uuid primary key,
  received_at timestamptz not null default now(),
  status text not null default 'new' check (status in ('new','contacted','in_review','closed')),
  lead_type text not null default 'agency_workflow_review' check (lead_type = 'agency_workflow_review'),
  source text not null default 'digitalavalokan.com/contact' check (source = 'digitalavalokan.com/contact'),
  name text not null check (length(name) between 1 and 100),
  business text not null check (length(business) between 1 and 160),
  email text not null check (length(email) between 3 and 254),
  lead_sources text not null default '' check (length(lead_sources) <= 200),
  workflow text not null check (length(workflow) between 10 and 2000),
  consent_at timestamptz not null default now(),
  consent_version text not null default 'workflow-review-v1',
  utm_source text not null default '' check (length(utm_source) <= 100),
  utm_medium text not null default '' check (length(utm_medium) <= 100),
  utm_campaign text not null default '' check (length(utm_campaign) <= 100)
);
create index workflow_reviews_received on public.workflow_review_enquiries(received_at desc);
create index workflow_reviews_email_received on public.workflow_review_enquiries(email, received_at desc);
alter table public.workflow_review_enquiries enable row level security;
revoke all on public.workflow_review_enquiries from public, anon, authenticated;
grant select, insert on public.workflow_review_enquiries to service_role;

-- Only the intake Edge Function calls this RPC. Serialize the short write so
-- simultaneous retries and rate checks produce one deterministic result.
create function public.record_workflow_review(p_id uuid, p_body jsonb)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  existing public.workflow_review_enquiries%rowtype;
begin
  perform pg_advisory_xact_lock(761894301);
  select * into existing from public.workflow_review_enquiries where id = p_id;
  if found then
    if (to_jsonb(existing) @> p_body) then return 'received'; end if;
    return 'conflict';
  end if;
  if (select count(*) from public.workflow_review_enquiries
      where email = p_body->>'email' and received_at > now() - interval '1 hour') >= 3
    or (select count(*) from public.workflow_review_enquiries
      where received_at > now() - interval '1 minute') >= 50 then
    return 'limited';
  end if;
  insert into public.workflow_review_enquiries
    (id, name, business, email, lead_sources, workflow, utm_source, utm_medium, utm_campaign)
  values
    (p_id, p_body->>'name', p_body->>'business', p_body->>'email', p_body->>'lead_sources',
     p_body->>'workflow', p_body->>'utm_source', p_body->>'utm_medium', p_body->>'utm_campaign');
  return 'received';
end;
$$;
revoke all on function public.record_workflow_review(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.record_workflow_review(uuid, jsonb) to service_role;

-- The enquiry and its outstanding email are committed in the same transaction.
-- Only the agency intake database runs this migration.
create table public.workflow_review_owner_alerts (
  enquiry_id uuid primary key references public.workflow_review_enquiries(id) on delete cascade,
  queued_at timestamptz not null default now(),
  sent_at timestamptz,
  provider_message_id text
);
alter table public.workflow_review_owner_alerts enable row level security;
revoke all on public.workflow_review_owner_alerts from public, anon, authenticated;
grant insert, select, update on public.workflow_review_owner_alerts to service_role;
create index workflow_review_owner_alerts_pending
  on public.workflow_review_owner_alerts(queued_at) where sent_at is null;

create schema if not exists agency_private;
revoke all on schema agency_private from public, anon, authenticated;
create function agency_private.queue_workflow_review_email()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.workflow_review_owner_alerts(enquiry_id) values (new.id);
  return new;
end;
$$;
revoke all on function agency_private.queue_workflow_review_email() from public, anon, authenticated;
create trigger queue_workflow_review_email after insert on public.workflow_review_enquiries
  for each row when (new.lead_type = 'agency_workflow_review')
  execute function agency_private.queue_workflow_review_email();

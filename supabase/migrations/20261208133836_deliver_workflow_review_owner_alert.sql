create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

alter table public.workflow_review_owner_alerts
  add column ticket_hash bytea,
  add column claimed_at timestamptz,
  add column retry_at timestamptz not null default now(),
  add column attempts integer not null default 0;

-- The scheduler sends a short-lived ticket to the dedicated workflow. The
-- webhook request contains no customer data. Activate the schedule only after
-- the sender is connected and the n8n workflow is published.
create function agency_private.dispatch_owner_alerts() returns void
language plpgsql security invoker set search_path = '' as $$
declare
  row_id uuid;
  ticket uuid;
begin
  for row_id in select enquiry_id from public.workflow_review_owner_alerts
      where sent_at is null and retry_at <= now()
      order by queued_at limit 50 for update skip locked
  loop
    ticket := gen_random_uuid();
    update public.workflow_review_owner_alerts set
      ticket_hash = extensions.digest(ticket::text, 'sha256'), claimed_at = null,
      attempts = attempts + 1,
      retry_at = now() + make_interval(mins => least(30, 5 * (attempts + 1)))
      where enquiry_id = row_id;
    perform net.http_post(
      url := 'https://automation.salessetu.in/webhook/agency-workflow-review-owner',
      body := jsonb_build_object('id', row_id, 'ticket', ticket),
      timeout_milliseconds := 10000);
  end loop;
end;
$$;
revoke all on function agency_private.dispatch_owner_alerts() from public, anon, authenticated;

create function public.handle_owner_alert(p_action text, p_id uuid, p_ticket uuid, p_message_id text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  found_id uuid;
  payload jsonb;
begin
  if p_action = 'claim' then
    update public.workflow_review_owner_alerts set claimed_at = now()
      where enquiry_id = p_id and ticket_hash = extensions.digest(p_ticket::text,'sha256')
        and claimed_at is null and sent_at is null and retry_at > now()
      returning enquiry_id into found_id;
    if found_id is null then return null; end if;
    select jsonb_build_object('id',id, 'name',name, 'business',business, 'email',email,
      'workflow',workflow, 'lead_sources',lead_sources) into payload
      from public.workflow_review_enquiries where id = found_id and lead_type = 'agency_workflow_review';
    return payload;
  elsif p_action = 'ack' and length(p_message_id) between 1 and 512 then
    update public.workflow_review_owner_alerts set sent_at = coalesce(sent_at,now()), provider_message_id = p_message_id
      where enquiry_id = p_id and ticket_hash = extensions.digest(p_ticket::text,'sha256')
        and claimed_at is not null and (sent_at is null or provider_message_id = p_message_id)
      returning enquiry_id into found_id;
    if found_id is not null then return jsonb_build_object('sent',true); end if;
  end if;
  return null;
end;
$$;
revoke all on function public.handle_owner_alert(text,uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.handle_owner_alert(text,uuid,uuid,text) to service_role;

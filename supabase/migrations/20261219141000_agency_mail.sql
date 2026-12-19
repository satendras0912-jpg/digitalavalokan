CREATE OR REPLACE FUNCTION public.record_workflow_review(p_id uuid, p_body jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
    (id, name, business, email, lead_sources, workflow, utm_source, utm_medium, utm_campaign, consent_version)
  values
    (p_id, p_body->>'name', p_body->>'business', p_body->>'email', p_body->>'lead_sources',
     p_body->>'workflow', p_body->>'utm_source', p_body->>'utm_medium', p_body->>'utm_campaign',
     case when p_body->>'consent_version'='workflow-review-v2' then 'workflow-review-v2' else 'workflow-review-v1' end);
  return 'received';
end;
$function$;

-- Staged with delivery OFF. Only a database administrator can set the endpoint or activation time.
create table agency_private.mail_settings (
  singleton boolean primary key default true check(singleton),
  endpoint text check(endpoint ~ '^https://automation[.]salessetu[.]in/webhook/[a-zA-Z0-9_-]+$'),
  enabled_from timestamptz,
  qa_id uuid,
  check (enabled_from is null or qa_id is null)
);
insert into agency_private.mail_settings default values;
create table agency_private.outbox (
  id uuid primary key default gen_random_uuid(),
  event_key text unique not null,
  kind text not null check(kind in ('receipt','pending','appointment','daily')),
  queued_at timestamptz not null default now(),
  attempts int not null default 0,
  retry_at timestamptz not null default now(),
  ticket_hash bytea,
  claimed_at timestamptz,
  sent_at timestamptz,
  provider_message_id text
);
create index agency_mail_due on agency_private.outbox(retry_at) where claimed_at is null;
revoke all on agency_private.outbox,agency_private.mail_settings from public,anon,authenticated,service_role;

-- Recompute before claim. A cancelled or moved slot cannot claim its stale ticket.
create function agency_private.due_mail(at_time timestamptz)
returns table(event_key text,kind text,recipient text,subject text,body text)
language sql stable security invoker set search_path='' as $$
with config as (
  select s.*, a.mailbox, (at_time at time zone 'Asia/Kolkata')::date as today,
         (at_time at time zone 'Asia/Kolkata')::time as local_time
  from agency_private.mail_settings s cross join public.agency_owner_access a
  where s.enabled_from <= at_time or s.qa_id is not null
), leads as (
  select e.id,e.received_at,e.email,coalesce(f.stage,case when e.status='new' then 'new' else 'contacted' end) stage,
    f.appointment, e.consent_at is not null and e.consent_version='workflow-review-v2'
      and e.email ~ '^[a-z0-9_+%.''-]+@[a-z0-9-]+([.][a-z0-9-]+)+$'
      and length(e.email)<=254 as can_email
  from public.workflow_review_enquiries e left join public.agency_followups f on f.enquiry_id=e.id
  cross join config c
  where e.lead_type='agency_workflow_review' and e.source='digitalavalokan.com/contact'
    and e.status<>'closed' and e.received_at<=at_time
    and (e.received_at>=c.enabled_from or (e.id=c.qa_id and e.email=c.mailbox))
    and coalesce(f.stage,'new') not in ('test','closed','cancelled')
  union all
  select f.id,f.created_at,null,f.stage,f.appointment,false
  from public.agency_followups f cross join config c
  where f.channel in ('phone','whatsapp') and f.created_at between c.enabled_from and at_time
    and f.stage not in ('test','closed','cancelled')
), stats as (
  select count(*) filter(where arrived=c.today-1) as incoming,
    count(*) filter(where arrived=c.today-1 and stage='booked') as booked,
    count(*) filter(where stage='new') as pending,
    count(*) filter(where stage='booked' and slot=c.today) as today_slots
  from config c cross join (
    select (e.received_at at time zone 'Asia/Kolkata')::date arrived,
      coalesce(f.stage,case when e.status='new' then 'new' else 'contacted' end) stage,
      (f.appointment at time zone 'Asia/Kolkata')::date slot
    from public.workflow_review_enquiries e left join public.agency_followups f on f.enquiry_id=e.id
    where e.lead_type='agency_workflow_review'
    union all
    select (created_at at time zone 'Asia/Kolkata')::date, stage, (appointment at time zone 'Asia/Kolkata')::date
    from public.agency_followups where channel<>'website'
  ) a where stage<>'test' and c.qa_id is null
), messages as (
  select 'receipt:'||l.id as k,'receipt' as typ,l.email as dest,
    'We received your enquiry | Digital Avalokan' as title,
    format(E'Thank you for contacting Digital Avalokan. We will review your request and follow up by email.\n\nYour reference is %s.\n\nFor changes or if you did not make this request, email contact@digitalavalokan.com.\n\nDigital Avalokan\nhttps://digitalavalokan.com',l.id) as msg
  from leads l where l.can_email and l.received_at>at_time-interval '1 day'
  union all
  select 'pending:'||l.id,'pending',c.mailbox,'Enquiry pending for 2 hours | Digital Avalokan',
    format(E'This enquiry is still marked New.\nReceived %s IST\nReference %s\n\nOpen the dashboard and update the status after replying.\nhttps://digitalavalokan.com/owner',
      to_char(l.received_at at time zone 'Asia/Kolkata','DD Mon YYYY HH24:MI'),l.id)
  from leads l cross join config c where l.stage='new' and l.received_at<=at_time-interval '2 hours'
  union all
  select 'appointment:'||l.id||':'||extract(epoch from l.appointment),'appointment',l.email,
    'Your upcoming consultation | Digital Avalokan',
    format(E'Your consultation with Digital Avalokan is scheduled for %s IST (India time).\n\nPlease use the meeting details agreed with our team. To reschedule or cancel, email contact@digitalavalokan.com.\n\nYour reference is %s.\n\nDigital Avalokan',
      to_char(l.appointment at time zone 'Asia/Kolkata','DD Mon YYYY HH24:MI'),l.id)
  from leads l where l.can_email and l.stage='booked'
    and l.appointment>at_time and l.appointment<=at_time+interval '1 hour'
  union all
  select 'daily:'||c.today,'daily',c.mailbox,'Daily agency report | Digital Avalokan | '||to_char(c.today,'DD Mon YYYY'),
    format(E'%s IST\nEnquiries received yesterday: %s\nOf those, consultations booked: %s\nStill marked New across all dates: %s\nConsultations scheduled today: %s\n\nTest entries are excluded. View your leads at https://digitalavalokan.com/owner',
      to_char(c.today,'DD Mon YYYY'),s.incoming,s.booked,s.pending,s.today_slots)
  from config c cross join stats s
  where c.qa_id is not null or (c.local_time >= time '09:00' and c.enabled_from <= (c.today + time '09:00') at time zone 'Asia/Kolkata')
)
select case when c.qa_id is not null then 'qa:'||c.qa_id||':' else '' end||k,typ,
  case when c.qa_id is not null then c.mailbox else dest end,
  case when c.qa_id is not null then '[QA] ' else '' end||title,
  case when c.qa_id is not null then E'Owner-only test. Sample data.\n\n' else '' end||msg
from messages cross join config c;
$$;

create function agency_private.dispatch_agency_mail() returns void
language plpgsql security invoker set search_path='' as $$
declare
  hook text;
  item uuid;
  ticket uuid;
begin
  select endpoint into hook from agency_private.mail_settings
    where enabled_from<=now() or qa_id is not null;
  if hook is null then return; end if;
  insert into agency_private.outbox(event_key,kind)
    select event_key,kind from agency_private.due_mail(now())
    on conflict(event_key) do nothing;
  for item in select o.id from agency_private.outbox o
    join agency_private.due_mail(now()) d using(event_key)
    where o.claimed_at is null and o.retry_at<=now() and o.attempts<6
    order by o.queued_at limit 25 for update of o skip locked
  loop
    ticket:=gen_random_uuid();
    update agency_private.outbox set ticket_hash=extensions.digest(ticket::text,'sha256'),
      attempts=attempts+1,retry_at=now()+make_interval(mins=>least(15,2+attempts*2))
      where id=item;
    perform net.http_post(url:=hook,body:=jsonb_build_object('id',item,'ticket',ticket),timeout_milliseconds:=10000);
  end loop;
end;
$$;

-- After a claim never automatically repeat delivery, even if the provider acknowledgement is lost.
create function public.handle_agency_mail(p_action text,p_id uuid,p_ticket uuid,p_message_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  target text;
  payload jsonb;
begin
  if p_action='claim' then
    select event_key into target from agency_private.outbox
      where id=p_id and ticket_hash=extensions.digest(p_ticket::text,'sha256')
        and claimed_at is null and retry_at>now() for update;
    if not found then return null; end if;
    select jsonb_build_object('recipient',recipient,'subject',subject,'body',body)
      into payload from agency_private.due_mail(now()) where event_key=target;
    if payload is null then return null; end if;
    update agency_private.outbox set claimed_at=now() where id=p_id;
    return payload;
  elsif p_action='ack' and length(p_message_id) between 1 and 512 then
    update agency_private.outbox set sent_at=coalesce(sent_at,now()),provider_message_id=p_message_id
      where id=p_id and ticket_hash=extensions.digest(p_ticket::text,'sha256')
        and claimed_at is not null and (sent_at is null or provider_message_id=p_message_id);
    if found then return jsonb_build_object('sent',true); end if;
  end if;
  return null;
end;
$$;
revoke all on function agency_private.due_mail(timestamptz),agency_private.dispatch_agency_mail(),public.handle_agency_mail(text,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.handle_agency_mail(text,uuid,uuid,text) to service_role;
select cron.schedule('agency-transactional-followup','* * * * *','select agency_private.dispatch_agency_mail()');

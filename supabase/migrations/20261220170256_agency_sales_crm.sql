-- Extend the existing service-only register. Never put customer messages in the reminder outbox.
alter table public.agency_followups
 add column deal jsonb,
 add column contacted_at timestamptz,
 add constraint agency_deal_shape check (deal is null or (
   jsonb_typeof(deal)='object' and octet_length(deal::text)<=6000
   and deal ?& array['step','value','service']
   and deal->>'step' in ('new','qualified','meeting','proposal','won','lost')
   and jsonb_typeof(deal->'value')='number' and (deal->>'value')::numeric between 0 and 99999999999999
   and deal - array['step','value','service','client','business','area','need','budget','start','scope']::text[]='{}'::jsonb
 ));
create function agency_private.stamp_contact() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.stage<>'contacted' then new.contacted_at:=null;
 elsif tg_op='INSERT' or old.stage is distinct from new.stage then new.contacted_at:=now();
 else new.contacted_at:=coalesce(old.contacted_at,old.updated_at); end if;
 return new;
end; $$;
revoke all on function agency_private.stamp_contact() from public, anon, authenticated;
create trigger agency_contact_clock before insert or update on public.agency_followups
for each row execute function agency_private.stamp_contact();

CREATE OR REPLACE FUNCTION agency_private.due_mail(at_time timestamp with time zone)
 RETURNS TABLE(event_key text, kind text, recipient text, subject text, body text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
  where f.channel in ('phone','whatsapp','instagram','messenger') and f.created_at between c.enabled_from and at_time
    and f.stage not in ('test','closed','cancelled')
), open_tasks as (
 select l.id,l.stage,l.received_at,f.review_at,
    coalesce(f.contacted_at,f.updated_at,l.received_at) as contacted
 from leads l left join public.agency_followups f on l.id=f.id
 where l.stage in ('new','contacted') and not coalesce(f.client_won,false)
   and coalesce(f.deal->>'step','new') not in ('lost','won')
), reminders as (
 select t.id,d.due,d.label
 from open_tasks t cross join lateral (
   select * from (values
     (t.received_at+interval '1 hour','1h',t.stage='new'),
     (t.received_at+interval '24 hours','24h',t.stage='new'),
     (t.received_at+interval '72 hours','72h',t.stage='new'),
     (t.contacted+interval '24 hours','review 24h',t.stage='contacted' and t.review_at is null),
     (t.contacted+interval '72 hours','review 72h',t.stage='contacted' and t.review_at is null),
     (t.review_at,'scheduled',t.stage='contacted' and t.review_at is not null)
   ) v(due,label,eligible)
   where eligible and due<=at_time order by due desc limit 1
 ) d
), sales as (
 select count(*) filter(where f.client_won) as won,
   coalesce(sum(f.revenue_inr) filter(where f.client_won),0) as collected,
   coalesce(sum((f.deal->>'value')::numeric) filter(where not f.client_won and f.stage in ('new','contacted','booked')
     and f.deal->>'step' not in ('lost','won')),0)/100 as pipeline,
   count(*) filter(where f.deal->>'step'='proposal' and not f.client_won and f.stage in ('new','contacted','booked')) as proposals
 from public.agency_followups f cross join config cfg where cfg.qa_id is null and f.stage<>'test'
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
  select 'crm:'||r.id||':'||r.label||':'||extract(epoch from r.due),'pending',c.mailbox,
    'Agency follow-up due | '||r.label||' | Digital Avalokan',
    format(E'Please review the enquiry due %s IST.\nReference %s\n\nhttps://digitalavalokan.com/owner',
       to_char(r.due at time zone 'Asia/Kolkata','DD Mon YYYY HH24:MI'),r.id)
  from reminders r cross join config c where c.qa_id is null and r.due>at_time-interval '1 day'
  union all
  select 'appointment:'||l.id||':'||extract(epoch from l.appointment),'appointment',l.email,
    'Your upcoming consultation | Digital Avalokan',
    format(E'Your consultation with Digital Avalokan is scheduled for %s IST (India time).\n\nPlease use the meeting details agreed with our team. To reschedule or cancel, email contact@digitalavalokan.com.\n\nYour reference is %s.\n\nDigital Avalokan',
      to_char(l.appointment at time zone 'Asia/Kolkata','DD Mon YYYY HH24:MI'),l.id)
  from leads l where l.can_email and l.stage='booked'
    and l.appointment>at_time and l.appointment<=at_time+interval '1 hour'
  union all
  select 'daily:'||c.today,'daily',c.mailbox,'Daily agency report | Digital Avalokan | '||to_char(c.today,'DD Mon YYYY'),
    format(E'%s IST\nEnquiries received yesterday: %s\nOf those, consultations booked: %s\nStill marked New across all dates: %s\nConsultations scheduled today: %s\nFollow-ups due now: %s\nOpen proposals: %s\nOpen pipeline (INR): %s\nClients won to date: %s\nCollected to date (INR): %s\n\nTest entries are excluded. View your leads at https://digitalavalokan.com/owner',
      to_char(c.today,'DD Mon YYYY'),s.incoming,s.booked,s.pending,s.today_slots,(select count(*) from reminders),m.proposals,round(m.pipeline,2),m.won,m.collected)
  from config c cross join stats s cross join sales m
  where c.qa_id is not null or (c.local_time >= time '09:00' and c.enabled_from <= (c.today + time '09:00') at time zone 'Asia/Kolkata')
)
select case when c.qa_id is not null then 'qa:'||c.qa_id||':' else '' end||k,typ,
  case when c.qa_id is not null then c.mailbox else dest end,
  case when c.qa_id is not null then '[QA] ' else '' end||title,
  case when c.qa_id is not null then E'Owner-only test. Sample data.\n\n' else '' end||msg
from messages cross join config c;
$function$

-- Run in an isolated transaction. All fixtures and queued alerts roll back.
begin;
do $test$
declare
  eid uuid:=gen_random_uuid();
  oldid uuid:=gen_random_uuid();
  aid uuid:=gen_random_uuid();
  tid uuid:=gen_random_uuid();
  mid uuid:=gen_random_uuid();
  check_time timestamptz:=((now() at time zone 'Asia/Kolkata')::date+1+time '09:00') at time zone 'Asia/Kolkata';
  input jsonb:='{"name":"QA","business":"Test","email":"example@example.org","lead_sources":"","workflow":"Synthetic test only","utm_source":"","utm_campaign":"","utm_medium":"","consent_version":"workflow-review-v2"}';
  res jsonb;
begin
  update agency_private.mail_settings set enabled_from=now()-interval '1 min',qa_id=null,endpoint=null;
  if has_function_privilege('anon','public.handle_agency_mail(text,uuid,uuid,text)','EXECUTE')
      or has_function_privilege('authenticated','public.handle_agency_mail(text,uuid,uuid,text)','EXECUTE')
      or has_table_privilege('anon','agency_private.outbox','SELECT') then raise exception 'public access'; end if;
  if public.record_workflow_review(eid,input)<>'received' or public.record_workflow_review(eid,input)<>'received' then raise exception 'submission'; end if;
  perform public.record_workflow_review(oldid,input-'consent_version');
  if exists(select from agency_private.due_mail(now()) where event_key='receipt:'||oldid) then raise exception 'old consent'; end if;
  if (select count(*) from agency_private.due_mail(now()) where kind='receipt' and recipient='example@example.org')<>1 then raise exception 'receipt'; end if;
  update public.workflow_review_enquiries set received_at=now()-interval '1 day' where id=oldid;
  if exists(select from agency_private.due_mail(now()) where event_key like '%'||oldid||'%') then raise exception 'backfill'; end if;
  if exists(select from agency_private.due_mail(now()+interval '119 minutes') where event_key='pending:'||eid)
     or not exists(select from agency_private.due_mail(now()+interval '2 hours') where event_key='pending:'||eid)
     then raise exception 'pending boundary'; end if;
  if exists(select from agency_private.due_mail(check_time-interval '1 second') where kind='daily')
    or (select count(*) from agency_private.due_mail(check_time) where kind='daily')<>1 then raise exception 'IST boundary'; end if;
  insert into public.agency_followups(id,enquiry_id,channel,stage) values(eid,eid,'website','contacted');
  if exists(select from agency_private.due_mail(now()+interval '2 hours') where event_key='pending:'||eid) then raise exception 'contacted'; end if;
  update public.agency_followups set stage='booked',appointment=now()+interval '1 hour' where id=eid;
  if exists(select from agency_private.due_mail(now()-interval '1 second') where kind='appointment')
    or not exists(select from agency_private.due_mail(now()) where kind='appointment' and recipient='example@example.org')
    or exists(select from agency_private.due_mail(now()+interval '1 hour') where kind='appointment' and recipient='example@example.org')
    then raise exception 'appointment boundary'; end if;
  insert into agency_private.outbox(id,event_key,kind,ticket_hash,retry_at)
    select aid,event_key,kind,extensions.digest(tid::text,'sha256'),now()+interval '2 minutes'
      from agency_private.due_mail(now()) where kind='appointment' and recipient='example@example.org';
  update public.agency_followups set appointment=now()+interval '30 minutes' where id=eid;
  if public.handle_agency_mail('claim',aid,tid,'') is not null then raise exception 'stale ticket'; end if;
  update agency_private.outbox set event_key=(select event_key from agency_private.due_mail(now()) where kind='appointment' and recipient='example@example.org') where id=aid;
  if public.handle_agency_mail('claim',aid,gen_random_uuid(),'') is not null then raise exception 'wrong ticket'; end if;
  res:=public.handle_agency_mail('claim',aid,tid,'');
  if res->>'recipient' is distinct from 'example@example.org' or public.handle_agency_mail('claim',aid,tid,'') is not null then raise exception 'single claim'; end if;
  if public.handle_agency_mail('ack',aid,tid,'same') is null or public.handle_agency_mail('ack',aid,tid,'same') is null
      or public.handle_agency_mail('ack',aid,tid,'unexpected') is not null then raise exception 'ack'; end if;
  update public.agency_followups set stage='cancelled',appointment=null where id=eid;
  if exists(select from agency_private.due_mail(now()) where event_key like '%'||eid||'%') then raise exception 'cancelled'; end if;
  update public.agency_followups set stage='test' where id=eid;
  if exists(select from agency_private.due_mail(now()) where event_key like '%'||eid||'%') then raise exception 'test'; end if;
  insert into public.agency_followups(id,label,channel,stage,appointment) values(mid,'QA','phone','booked',now()+interval '1 hour');
  if exists(select from agency_private.due_mail(now()) where event_key like '%'||mid||'%') then raise exception 'manual'; end if;
  update agency_private.mail_settings set enabled_from=null,qa_id=eid;
  if exists(select from agency_private.due_mail(now()) where recipient<>(select mailbox from public.agency_owner_access)) then raise exception 'qa lock'; end if;
end
$test$;
select 'mail checks passed' as result;
rollback;

-- The owner API already reads this RLS-protected table. Never store message bodies.
alter table public.agency_followups
  drop constraint agency_followups_channel_check,
  add constraint agency_followups_channel_check check (channel in ('website','phone','whatsapp','instagram','messenger')),
  add column dm_sender text,
  add column dm_keyword text,
  add column dm_latest text,
  add column dm_received_at timestamptz,
  add constraint agency_dm_fields check (
    (channel in ('instagram','messenger') and dm_sender is not null and dm_sender ~ '^[0-9]{5,32}$'
      and dm_keyword is not null and dm_latest is not null and dm_received_at is not null)
    or (channel not in ('instagram','messenger') and dm_sender is null and dm_keyword is null
      and dm_latest is null and dm_received_at is null)
  );
create unique index agency_dm_sender_idx on public.agency_followups(channel,dm_sender)
  where dm_sender is not null;

create function public.agency_receive_dm(p_channel text,p_sender text,p_keyword text,p_at timestamptz)
returns void language plpgsql security invoker set search_path='' as $$
begin
  if p_channel not in ('instagram','messenger') or p_sender !~ '^[0-9]{5,32}$'
    or p_keyword not in ('DA AUDIT','DA VISIT','DA CLIPS','DA AREA','DA DESIGN','DA FLOW','DA SEARCH','DA DEMO',
    'DA COST','DA QUOTE','DA DESK','DA INTENT','DA WALK','DA SLOT','DA VIDEO','DA GROWTH')
    or p_at < now()-interval '24 hours' or p_at > now()+interval '5 minutes' then
    raise exception 'Invalid agency event';
  end if;
  insert into public.agency_followups as f
    (id,channel,label,stage,created_at,dm_sender,dm_keyword,dm_latest,dm_received_at)
  values(gen_random_uuid(),p_channel,p_keyword||' · '||right(p_sender,6),'new',p_at,
    p_sender,p_keyword,p_keyword,p_at)
  on conflict (channel,dm_sender) where dm_sender is not null do update
    set dm_latest=excluded.dm_latest, dm_received_at=excluded.dm_received_at, updated_at=clock_timestamp()
    where excluded.dm_received_at>f.dm_received_at and f.stage not in ('test','closed','cancelled');
end;
$$;
revoke all on function public.agency_receive_dm(text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.agency_receive_dm(text,text,text,timestamptz) to service_role;

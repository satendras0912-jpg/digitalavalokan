-- No anonymous reads or direct client writes. The owner function verifies Google identity.
create table public.agency_followups (
  id uuid primary key,
  enquiry_id uuid unique references public.workflow_review_enquiries(id) on delete cascade,
  channel text not null check(channel in ('website','phone','whatsapp')),
  label text check(length(label) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  stage text not null check(stage in ('new','contacted','booked','cancelled','closed','test')),
  appointment timestamptz,
  check((channel='website' and enquiry_id is not null and id=enquiry_id and label is null)
     or (channel<>'website' and enquiry_id is null and label is not null)),
  check((stage='booked')=(appointment is not null))
);
create table public.agency_click_totals (
  day date not null,
  channel text not null check(channel in ('gbp','google','other')),
  event text not null check(event in ('landing','call','whatsapp')),
  total bigint not null default 1 check(total>0),
  primary key(day,channel,event)
);
alter table public.agency_followups enable row level security;
alter table public.agency_click_totals enable row level security;
revoke all on public.agency_followups, public.agency_click_totals from public,anon,authenticated;
grant select,insert,update on public.agency_followups, public.agency_click_totals to service_role;
create function public.agency_count_event(p_channel text,p_event text)
returns void language sql security invoker set search_path='' as $$
  insert into public.agency_click_totals(day,channel,event)
  values((now() at time zone 'Asia/Kolkata')::date,p_channel,p_event)
  on conflict(day,channel,event) do update set total=public.agency_click_totals.total+1;
$$;
revoke execute on function public.agency_count_event(text,text) from public,anon,authenticated;
grant execute on function public.agency_count_event(text,text) to service_role;

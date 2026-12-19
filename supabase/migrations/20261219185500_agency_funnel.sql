-- Preserve all existing bookings, email rules and aggregate history.
alter table public.agency_click_totals
 drop constraint agency_click_totals_channel_check,
 drop constraint agency_click_totals_event_check,
 add constraint agency_click_totals_channel_check check (channel in ('gbp','google','google_ads','meta','linkedin','other')),
 add constraint agency_click_totals_event_check check (event in ('landing','call','whatsapp','audit_start','audit_complete','consultation_click','email'));

alter table public.agency_followups
 add column client_won boolean not null default false,
 add column revenue_inr numeric(14,2) not null default 0,
 add constraint agency_sale_valid check (revenue_inr >= 0 and revenue_inr < 1000000000000 and (client_won or revenue_inr=0));

-- No contact details, form answers or tokens. Only server functions can access this table.
create table public.agency_measurement (
 enquiry_id uuid primary key references public.workflow_review_enquiries(id) on delete cascade,
 captured_at timestamptz not null default now(),
 event_key uuid not null unique,
 withdrawal_key uuid not null unique,
 ga_client text check(length(ga_client)<=64),
 fbp text check(length(fbp)<=100),
 fbc text check(length(fbc)<=260),
 browser_agent text check(length(browser_agent)<=400),
 page text not null check(page in ('contact','automation-audit')),
 meta_lead_sent boolean not null default false,
 meta_booked_sent boolean not null default false,
 ga_booked_sent boolean not null default false,
 first_booking timestamptz
);
alter table public.agency_measurement enable row level security;
revoke all on public.agency_measurement from public, anon, authenticated;
grant select,insert,update,delete on public.agency_measurement to service_role;
create index agency_measurement_age on public.agency_measurement(captured_at);
select cron.schedule('agency-expire-measurement','15 1 * * *',
  $$delete from public.agency_measurement where captured_at < now()-interval '30 days'$$);

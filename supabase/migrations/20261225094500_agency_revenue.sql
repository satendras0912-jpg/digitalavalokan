-- Agency project only. New records start empty. CRM data is never migrated.
begin;
create table public.agency_revenue_records (
  id uuid primary key,
  kind text not null check (kind in ('prospects','tasks','proposals','clients','transactions','team')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 16384),
  version integer not null default 1 check (version > 0),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint revenue_money check (
    kind <> 'transactions' or (
      payload ?& array['amount','date','type','status']
      and jsonb_typeof(payload->'amount')='number'
      and (payload->>'amount')::numeric between 0.01 and 100000000
      and (payload->>'amount')::numeric = round((payload->>'amount')::numeric,2)
      and payload->>'type' in ('Income','Expense')
      and payload->>'status' in ('Pending','Paid','Cancelled')
    )
  )
);
alter table public.agency_revenue_records enable row level security;
revoke all on public.agency_revenue_records from public, anon, authenticated, service_role;
grant select, insert on public.agency_revenue_records to service_role;
grant update (payload, archived, version, updated_at) on public.agency_revenue_records to service_role;
create unique index agency_active_team_name on public.agency_revenue_records
  (lower(btrim(payload->>'name'))) where kind='team' and not archived;
create index agency_revenue_visible on public.agency_revenue_records (id) where not archived;
commit;

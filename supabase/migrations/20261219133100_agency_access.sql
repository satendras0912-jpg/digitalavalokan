-- Provision one approved mailbox separately. No email address belongs in public code.
create table public.agency_owner_access(
  singleton boolean primary key default true check(singleton),
  mailbox text not null unique
);
alter table public.agency_owner_access enable row level security;
revoke all on public.agency_owner_access from public,anon,authenticated,service_role;
grant select on public.agency_owner_access to service_role;

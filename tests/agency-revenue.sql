-- Run only in an isolated test database after the agency revenue migration.
begin;
do $$
begin
  if not exists (select 1 from pg_class where oid = 'public.agency_revenue_records'::regclass and relrowsecurity) then
    raise exception 'RLS disabled';
  end if;
  if has_table_privilege('anon','public.agency_revenue_records','SELECT')
    or has_table_privilege('authenticated','public.agency_revenue_records','INSERT')
    or has_table_privilege('service_role','public.agency_revenue_records','DELETE') then
    raise exception 'Unexpected privilege';
  end if;
end $$;
set local role service_role;
insert into public.agency_revenue_records(id,kind,payload)
  values('10000000-0000-4000-8000-000000000001','transactions',
  '{"amount":14999.75,"date":"2025-01-01","type":"Income","status":"Paid","category":"Monthly retainer","party":"Fixture","notes":""}');
do $$
begin
  update public.agency_revenue_records set version=2,archived=true
    where id='10000000-0000-4000-8000-000000000001' and version=1 and not archived;
  if not found then raise exception 'Cannot archive'; end if;
  update public.agency_revenue_records set version=2
    where id='10000000-0000-4000-8000-000000000001' and version=1 and not archived;
  if found then raise exception 'Stale update accepted'; end if;
  begin
    insert into public.agency_revenue_records(id,kind,payload)
      values('10000000-0000-4000-8000-000000000002','transactions',
      '{"amount":-1,"date":"2025-01-01","type":"Income","status":"Paid"}');
    raise exception 'Negative amount accepted';
  exception when check_violation then null;
  end;
end $$;
rollback;

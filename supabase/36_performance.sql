-- 36: Performance (audit 2026-12-11)

-- 1. Evaluate auth.uid() once per query instead of once per row in RLS policies
do $$
declare p record; q text; c text; stmt text;
begin
  for p in
    select tablename, policyname, qual, with_check from pg_policies
    where schemaname = 'public'
      and (coalesce(qual,'') || coalesce(with_check,'')) ~ '(?<!SELECT )auth\.(uid|jwt|email|role)\(\)'
  loop
    q := regexp_replace(p.qual,       '(?<!SELECT )auth\.(uid|jwt|email|role)\(\)', '(select auth.\1())', 'g');
    c := regexp_replace(p.with_check, '(?<!SELECT )auth\.(uid|jwt|email|role)\(\)', '(select auth.\1())', 'g');
    stmt := format('alter policy %I on public.%I', p.policyname, p.tablename);
    if q is not null then stmt := stmt || format(' using (%s)', q); end if;
    if c is not null then stmt := stmt || format(' with check (%s)', c); end if;
    execute stmt;
  end loop;
end $$;

-- 2. Index every foreign key that has no covering index
do $$
declare r record;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conname, a.attname
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    join pg_namespace n on n.oid = (select relnamespace from pg_class where oid = c.conrelid)
    where c.contype = 'f' and n.nspname = 'public' and array_length(c.conkey, 1) = 1
      and not exists (
        select 1 from pg_index i
        where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1]
      )
  loop
    execute format('create index if not exists %I on %s (%I)', left(r.conname || '_idx', 63), r.tbl, r.attname);
  end loop;
end $$;

-- 3. Duplicate indexes (an identical twin remains for each)
drop index if exists public.idx_campaign_logs_status;
drop index if exists public.idx_customers_phone;
drop index if exists public.idx_visits_customer;

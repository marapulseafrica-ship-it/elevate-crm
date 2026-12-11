-- 35: Security hardening (audit 2026-12-11)

-- 1. Agency-only tables were readable/writable with the public key.
--    The admin app uses the service role, which bypasses RLS, so no policies are needed.
alter table public.elevate_invoices  enable row level security;
alter table public.elevate_expenses  enable row level security;
alter table public.restaurant_notes  enable row level security;
revoke all on public.elevate_invoices, public.elevate_expenses, public.restaurant_notes from anon, authenticated;

-- 2. Trigger functions never need to be called directly through the API
--    (triggers fire without EXECUTE permission).
do $$
declare f text;
begin
  foreach f in array array[
    'agent_call_evidence','enforce_campaign_plan_features','enforce_campaign_rules',
    'enforce_combo_rules','enforce_customer_limit','enforce_menu_item_limit',
    'enforce_seasonal_promo','update_agent_lead_call_stats'
  ] loop
    execute format('revoke execute on function public.%I() from public, anon, authenticated', f);
  end loop;
end $$;

-- 3. Pin search_path on every public function that does not set one.
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('alter function %s set search_path = public, extensions', r.sig);
  end loop;
end $$;

-- 4. Old test campaigns stuck in "scheduled"
update public.campaigns set status = 'cancelled'
where status = 'scheduled' and coalesce(scheduled_at, created_at) < now() - interval '7 days';

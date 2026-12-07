-- Security fixes (applied 2026-12-08)

-- 1. Nobody can add themselves to another restaurant's team.
drop policy if exists "Users can manage their own memberships" on public.restaurant_users;

-- 2. Owners can't change their own plan, status, expiry or admin flag from the browser.
--    Server code using the service-role key (payment approval, admin dashboard) still can.
create or replace function public.protect_restaurant_billing_fields()
returns trigger language plpgsql security invoker set search_path = public as $$
declare
  jwt_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::json->>'role', '');
begin
  if current_user in ('authenticated', 'anon') or jwt_role in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.subscription_tier       := 'starter';
      new.subscription_status     := 'trial';
      new.subscription_expires_at := now() + interval '3 months';
      new.is_super_admin          := false;
    else
      new.subscription_tier       := old.subscription_tier;
      new.subscription_status     := old.subscription_status;
      new.subscription_expires_at := old.subscription_expires_at;
      new.is_super_admin          := old.is_super_admin;
      new.owner_user_id           := old.owner_user_id;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists protect_restaurant_billing_fields on public.restaurants;
create trigger protect_restaurant_billing_fields
  before insert or update on public.restaurants
  for each row execute function public.protect_restaurant_billing_fields();

-- 3. Website leads: public may submit, but not read or edit.
drop policy if exists "Service role reads all" on public.elevate_leads;
drop policy if exists "Service role updates" on public.elevate_leads;

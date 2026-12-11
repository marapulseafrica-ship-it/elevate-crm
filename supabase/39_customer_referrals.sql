-- 39: Customer referrals (Pro & Premium)
-- A customer shares their link, a NEW friend checks in through it, and the referral is
-- confirmed only when the friend's order is completed (or the owner confirms it by hand).

-- Restaurant settings (owner sets their own rewards)
alter table public.restaurants
  add column if not exists referral_enabled boolean not null default true,
  add column if not exists referral_friend_percent numeric(5,2) not null default 10
    check (referral_friend_percent between 1 and 50),
  add column if not exists referral_referrer_percent numeric(5,2) not null default 10
    check (referral_referrer_percent between 1 and 50);

-- Each customer's personal invite code (unique within the restaurant)
alter table public.customers add column if not exists referral_code text;
create unique index if not exists customers_restaurant_referral_code
  on public.customers (restaurant_id, referral_code) where referral_code is not null;

create or replace function public.ensure_referral_code(p_customer_id uuid)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v text; rid uuid; tries int := 0;
begin
  select referral_code, restaurant_id into v, rid from customers where id = p_customer_id;
  if v is not null then return v; end if;
  loop
    -- 6 characters without look-alikes (0/O, 1/I/L)
    v := array_to_string(array(
      select substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1)
      from generate_series(1, 6)), '');
    begin
      update customers set referral_code = v where id = p_customer_id and referral_code is null;
      return (select referral_code from customers where id = p_customer_id);
    exception when unique_violation then
      tries := tries + 1;
      if tries > 10 then raise; end if;
    end;
  end loop;
end $$;
revoke execute on function public.ensure_referral_code(uuid) from public, anon, authenticated;

-- One row per referred friend (a friend can only ever be referred once)
create table if not exists public.customer_referrals (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  referrer_id uuid not null references public.customers(id) on delete cascade,
  friend_id uuid not null unique references public.customers(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','confirmed','rejected','capped')),
  decided_via text,                          -- order_completed | owner
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  friend_reward_used_at timestamptz,
  friend_reward_order_id uuid references public.orders(id) on delete set null,
  referrer_reward_used_at timestamptz,
  referrer_reward_order_id uuid references public.orders(id) on delete set null,
  check (referrer_id <> friend_id)
);
create index if not exists customer_referrals_restaurant_idx on public.customer_referrals (restaurant_id, created_at desc);
create index if not exists customer_referrals_referrer_idx on public.customer_referrals (referrer_id, status);
create index if not exists customer_referrals_friend_order_idx on public.customer_referrals (friend_reward_order_id);
create index if not exists customer_referrals_referrer_order_idx on public.customer_referrals (referrer_reward_order_id);

alter table public.customer_referrals enable row level security;
drop policy if exists referrals_owner_select on public.customer_referrals;
create policy referrals_owner_select on public.customer_referrals for select to authenticated
  using (restaurant_id in (select user_restaurant_ids()));
revoke all on public.customer_referrals from anon;
revoke insert, update, delete, truncate on public.customer_referrals from authenticated;
grant select on public.customer_referrals to authenticated;

-- The old trigger counted a referral the moment it was recorded. Counts now only include confirmed ones.
drop trigger if exists trigger_update_referral_count on public.customers;

create or replace function public._refresh_referral_count(p_referrer uuid)
returns void language sql security definer set search_path = public as $$
  update customers set referral_count =
    (select count(*) from customer_referrals where referrer_id = p_referrer and status = 'confirmed')
  where id = p_referrer;
$$;

-- Confirm or reject. Confirming respects the cap: at most 3 rewarded referrals per referrer per month.
create or replace function public._decide_referral(p_id uuid, p_status text, p_via text)
returns text language plpgsql security definer set search_path = public as $$
declare r customer_referrals; n int; final text := p_status;
begin
  select * into r from customer_referrals where id = p_id for update;
  if not found then raise exception 'REFERRAL_NOT_FOUND'; end if;
  if p_status not in ('confirmed','rejected') then raise exception 'BAD_STATUS'; end if;
  if r.status = p_status then return r.status; end if;

  if p_status = 'confirmed' then
    select count(*) into n from customer_referrals
      where referrer_id = r.referrer_id and status = 'confirmed' and id <> r.id
        and decided_at >= date_trunc('month', now());
    if n >= 3 then final := 'capped'; end if;
  end if;

  update customer_referrals set status = final, decided_via = p_via, decided_at = now() where id = p_id;
  perform _refresh_referral_count(r.referrer_id);
  return final;
end $$;
revoke execute on function public._decide_referral(uuid, text, text) from public, anon, authenticated;
revoke execute on function public._refresh_referral_count(uuid) from public, anon, authenticated;

-- Owner's buttons on the Referrals page
create or replace function public.decide_referral(p_id uuid, p_status text)
returns text language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  select restaurant_id into rid from customer_referrals where id = p_id;
  if rid is null or rid not in (select user_restaurant_ids()) then raise exception 'NOT_ALLOWED'; end if;
  return _decide_referral(p_id, p_status, 'owner');
end $$;
revoke execute on function public.decide_referral(uuid, text) from public, anon;
grant execute on function public.decide_referral(uuid, text) to authenticated;

-- A friend's order being completed (served and paid) is the proof they really came
create or replace function public.confirm_referral_on_order()
returns trigger language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status is distinct from 'completed')
     and new.customer_id is not null then
    select id into rid from customer_referrals where friend_id = new.customer_id and status = 'pending';
    if rid is not null then perform _decide_referral(rid, 'confirmed', 'order_completed'); end if;
  end if;
  return new;
end $$;
revoke execute on function public.confirm_referral_on_order() from public, anon, authenticated;
drop trigger if exists orders_confirm_referral on public.orders;
create trigger orders_confirm_referral after insert or update of status on public.orders
  for each row execute function public.confirm_referral_on_order();

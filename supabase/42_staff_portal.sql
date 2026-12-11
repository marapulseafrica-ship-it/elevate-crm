-- 42: Staff portal — staff log in with phone + 4-digit PIN at /s/<restaurant>.
-- Staff see and handle orders, mark dishes sold out, and see offers. Managers also see
-- today's cash-up and can edit dish names, prices and availability. Owners manage staff.
-- Everything here is used only by the server (service role); nothing is callable from browsers.

-- ── Staff accounts ─────────────────────────────────────────────────────────
create table if not exists public.restaurant_staff (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  phone text not null,
  role text not null default 'staff' check (role in ('staff', 'manager')),
  pin_hash text,
  is_active boolean not null default true,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  session_version int not null default 1,     -- bumped on PIN reset / removal to sign everyone out
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  unique (restaurant_id, phone)
);
create index if not exists restaurant_staff_restaurant_idx on public.restaurant_staff (restaurant_id);

alter table public.restaurant_staff enable row level security;
drop policy if exists staff_owner_select on public.restaurant_staff;
create policy staff_owner_select on public.restaurant_staff for select to authenticated
  using (restaurant_id in (select user_restaurant_ids()));
revoke all on public.restaurant_staff from anon, authenticated;
-- Owners can read the list, but never the PIN hash
grant select (id, restaurant_id, name, phone, role, is_active, locked_until, last_login_at, created_at)
  on public.restaurant_staff to authenticated;

create table if not exists public.staff_login_attempts (
  id bigserial primary key,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  ip text,
  phone text,
  success boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists staff_login_attempts_idx on public.staff_login_attempts (restaurant_id, ip, created_at desc);
alter table public.staff_login_attempts enable row level security;
revoke all on public.staff_login_attempts from anon, authenticated;

-- Plan limits: Basic 5, Pro 10, Premium 15 active staff
create or replace function public.plan_staff_limit(p_tier text)
returns int language sql immutable set search_path = public as $$
  select case coalesce(p_tier, 'basic') when 'premium' then 15 when 'pro' then 10 else 5 end;
$$;

create or replace function public.enforce_staff_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare n int; lim int;
begin
  if new.is_active and (tg_op = 'INSERT' or not old.is_active) then
    select plan_staff_limit(subscription_tier) into lim from restaurants where id = new.restaurant_id;
    select count(*) into n from restaurant_staff where restaurant_id = new.restaurant_id and is_active and id <> new.id;
    if n >= lim then raise exception 'STAFF_LIMIT_REACHED:%', lim; end if;
  end if;
  return new;
end $$;
drop trigger if exists restaurant_staff_limit on public.restaurant_staff;
create trigger restaurant_staff_limit before insert or update of is_active on public.restaurant_staff
  for each row execute function public.enforce_staff_limit();

create or replace function public.staff_set_pin(p_staff_id uuid, p_pin text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_pin !~ '^\d{4}$' then raise exception 'PIN_MUST_BE_4_DIGITS'; end if;
  update restaurant_staff
     set pin_hash = crypt(p_pin, gen_salt('bf', 8)),
         session_version = session_version + 1,
         failed_attempts = 0, locked_until = null
   where id = p_staff_id;
end $$;

-- Login with lockouts: 5 wrong PINs locks that account for 15 minutes;
-- 20 failures from one network in 15 minutes blocks that network for a while.
create or replace function public.staff_login(p_restaurant_id uuid, p_phone text, p_pin text, p_ip text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s restaurant_staff; fails int;
begin
  delete from staff_login_attempts where created_at < now() - interval '7 days';

  select count(*) into fails from staff_login_attempts
   where restaurant_id = p_restaurant_id and ip = p_ip and not success and created_at > now() - interval '15 minutes';
  if fails >= 20 then return jsonb_build_object('ok', false, 'error', 'too_many'); end if;

  select * into s from restaurant_staff where restaurant_id = p_restaurant_id and phone = p_phone and is_active;
  if not found or s.pin_hash is null then
    insert into staff_login_attempts(restaurant_id, ip, phone, success) values (p_restaurant_id, p_ip, p_phone, false);
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  if s.locked_until is not null and s.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked', 'minutes', ceil(extract(epoch from (s.locked_until - now())) / 60));
  end if;

  if crypt(p_pin, s.pin_hash) = s.pin_hash then
    update restaurant_staff set failed_attempts = 0, locked_until = null, last_login_at = now() where id = s.id;
    insert into staff_login_attempts(restaurant_id, ip, phone, success) values (p_restaurant_id, p_ip, p_phone, true);
    return jsonb_build_object('ok', true, 'staff_id', s.id, 'name', s.name, 'role', s.role, 'version', s.session_version);
  end if;

  insert into staff_login_attempts(restaurant_id, ip, phone, success) values (p_restaurant_id, p_ip, p_phone, false);
  if s.failed_attempts + 1 >= 5 then
    update restaurant_staff set failed_attempts = 0, locked_until = now() + interval '15 minutes' where id = s.id;
    return jsonb_build_object('ok', false, 'error', 'locked', 'minutes', 15);
  end if;
  update restaurant_staff set failed_attempts = failed_attempts + 1 where id = s.id;
  return jsonb_build_object('ok', false, 'error', 'invalid');
end $$;

-- ── Orders: payment, cancel reason, and who did what ──────────────────────
alter table public.orders
  add column if not exists payment_method text check (payment_method in ('cash','mtn','airtel','card','other')),
  add column if not exists paid_at timestamptz,
  add column if not exists cancel_reason text;

create table if not exists public.order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid references public.restaurant_staff(id) on delete set null,
  actor text not null,             -- staff name, or 'Owner'
  action text not null,            -- confirmed | completed | cancelled | reopened
  note text,
  created_at timestamptz not null default now()
);
create index if not exists order_events_order_idx on public.order_events (order_id, created_at);
create index if not exists order_events_restaurant_idx on public.order_events (restaurant_id, created_at desc);
create index if not exists order_events_staff_idx on public.order_events (staff_id);
alter table public.order_events enable row level security;
drop policy if exists order_events_owner_select on public.order_events;
create policy order_events_owner_select on public.order_events for select to authenticated
  using (restaurant_id in (select user_restaurant_ids()));
revoke all on public.order_events from anon;
revoke insert, update, delete, truncate on public.order_events from authenticated;
grant select on public.order_events to authenticated;

-- Staff actions go through one function so the change and its record always happen together
create or replace function public.staff_order_action(p_staff_id uuid, p_order_id uuid, p_action text, p_method text, p_reason text)
returns text language plpgsql security definer set search_path = public as $$
declare s restaurant_staff; o orders; new_status text;
begin
  select * into s from restaurant_staff where id = p_staff_id and is_active;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  select * into o from orders where id = p_order_id and restaurant_id = s.restaurant_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if o.status in ('completed', 'cancelled') then raise exception 'ORDER_ALREADY_CLOSED'; end if;

  if p_action = 'confirm' then
    if o.status <> 'pending' then raise exception 'ALREADY_CONFIRMED'; end if;
    new_status := 'confirmed';
    update orders set status = new_status where id = o.id;
  elsif p_action = 'complete' then
    if p_method is null or p_method not in ('cash','mtn','airtel','card','other') then raise exception 'PAYMENT_METHOD_REQUIRED'; end if;
    new_status := 'completed';
    update orders set status = new_status, payment_method = p_method, paid_at = now() where id = o.id;
  elsif p_action = 'cancel' then
    if coalesce(length(trim(p_reason)), 0) < 3 then raise exception 'REASON_REQUIRED'; end if;
    new_status := 'cancelled';
    update orders set status = new_status, cancel_reason = trim(p_reason) where id = o.id;
  else
    raise exception 'BAD_ACTION';
  end if;

  insert into order_events(order_id, restaurant_id, staff_id, actor, action, note)
  values (o.id, o.restaurant_id, s.id, s.name,
          case p_action when 'confirm' then 'confirmed' when 'complete' then 'completed' else 'cancelled' end,
          case when p_action = 'complete' then 'Paid: ' || p_method when p_action = 'cancel' then trim(p_reason) end);
  return new_status;
end $$;

-- Changes the owner makes from their own dashboard are recorded too
create or replace function public.log_owner_order_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and new.status is distinct from old.status then
    insert into order_events(order_id, restaurant_id, actor, action, note)
    values (new.id, new.restaurant_id, 'Owner',
            case new.status when 'pending' then 'reopened' else new.status end,
            case when new.status = 'cancelled' then new.cancel_reason
                 when new.status = 'completed' and new.payment_method is not null then 'Paid: ' || new.payment_method end);
  end if;
  return new;
end $$;
drop trigger if exists orders_log_owner_change on public.orders;
create trigger orders_log_owner_change after update of status on public.orders
  for each row execute function public.log_owner_order_change();

-- ── Sold out for today ─────────────────────────────────────────────────────
alter table public.menu_items add column if not exists sold_out_on date;

-- ── Today's cash-up (restaurant's own time zone) ───────────────────────────
create or replace function public.orders_day_summary(p_restaurant_id uuid, p_day date default null)
returns jsonb language sql stable security definer set search_path = public as $$
  with r as (
    select coalesce(timezone, case when country = 'UG' then 'Africa/Kampala' else 'Africa/Lusaka' end) tz
    from restaurants where id = p_restaurant_id
  ), d as (
    select coalesce(p_day, (now() at time zone (select tz from r))::date) as dday, (select tz from r) as tz
  ), o as (
    select orders.* from orders, d
    where restaurant_id = p_restaurant_id
      and (created_at at time zone d.tz)::date = d.dday
  )
  select jsonb_build_object(
    'day', (select dday from d),
    'orders', (select count(*) from o),
    'open', (select count(*) from o where status in ('pending','confirmed')),
    'completed', (select count(*) from o where status = 'completed'),
    'revenue', (select coalesce(sum(total_amount), 0) from o where status = 'completed'),
    'by_method', (select coalesce(jsonb_object_agg(m, t), '{}'::jsonb) from (
        select coalesce(payment_method, 'unrecorded') m, sum(total_amount) t from o where status = 'completed' group by 1) x),
    'cancelled', (select coalesce(jsonb_agg(jsonb_build_object(
        'table', o.table_number, 'amount', o.total_amount, 'reason', o.cancel_reason,
        'by', (select actor from order_events e where e.order_id = o.id and e.action = 'cancelled' order by created_at desc limit 1),
        'at', o.updated_at) order by o.updated_at), '[]'::jsonb) from o where status = 'cancelled')
  );
$$;

-- Server-only functions
revoke execute on function public.staff_set_pin(uuid, text) from public, anon, authenticated;
revoke execute on function public.staff_login(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.staff_order_action(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.enforce_staff_limit() from public, anon, authenticated;
revoke execute on function public.log_owner_order_change() from public, anon, authenticated;
revoke execute on function public.orders_day_summary(uuid, date) from public, anon, authenticated;

-- Owner's own cash-up card (checks the restaurant is theirs)
create or replace function public.owner_day_summary(p_restaurant_id uuid, p_day date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if p_restaurant_id not in (select user_restaurant_ids()) then raise exception 'NOT_ALLOWED'; end if;
  return orders_day_summary(p_restaurant_id, p_day);
end $$;
revoke execute on function public.owner_day_summary(uuid, date) from public, anon;
grant execute on function public.owner_day_summary(uuid, date) to authenticated;

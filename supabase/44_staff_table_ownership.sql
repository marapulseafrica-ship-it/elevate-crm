-- 44: Whoever confirms an order serves that table until it's paid. Other staff can see it but not
-- complete or cancel it. Managers can act on any order and hand a table to someone else.
-- Day summary gains a per-staff breakdown. (Applied via MCP; full function bodies live in the database:
-- staff_order_action(uuid, uuid, text, text, text, uuid) and orders_day_summary(uuid, date).)
alter table public.orders add column if not exists served_by_staff_id uuid references public.restaurant_staff(id) on delete set null;
create index if not exists orders_served_by_idx on public.orders (served_by_staff_id);

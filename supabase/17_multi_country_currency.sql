-- Multi-country support (Zambia ZMW, Uganda UGX)
-- Each payment stores the amount in the restaurant's local currency and the USD rate used.
alter table public.payments add column if not exists amount_local numeric;
alter table public.payments add column if not exists exchange_rate numeric;

-- Backfill existing Zambian payments
update public.payments
   set amount_local = amount_zmw,
       currency = 'ZMW'
 where amount_zmw is not null and amount_local is null;

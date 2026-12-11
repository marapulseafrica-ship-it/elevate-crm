-- 38: The segment view ran with its creator's rights, so it skipped the customers table's
-- row security and exposed every restaurant's customers to the public key.
alter view public.customers_with_segment set (security_invoker = true);
revoke all on public.customers_with_segment from anon;
revoke insert, update, delete, truncate, references, trigger on public.customers_with_segment from authenticated;

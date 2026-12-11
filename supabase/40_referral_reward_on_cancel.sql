-- 40: If an order that used a referral reward is cancelled, give the reward back
create or replace function public.release_referral_on_cancel()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    update customer_referrals set friend_reward_used_at = null, friend_reward_order_id = null
      where friend_reward_order_id = new.id;
    update customer_referrals set referrer_reward_used_at = null, referrer_reward_order_id = null
      where referrer_reward_order_id = new.id;
  end if;
  return new;
end $$;
revoke execute on function public.release_referral_on_cancel() from public, anon, authenticated;
drop trigger if exists orders_release_referral on public.orders;
create trigger orders_release_referral after update of status on public.orders
  for each row execute function public.release_referral_on_cancel();

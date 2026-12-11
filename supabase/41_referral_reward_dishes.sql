-- 41: Which dishes each referral reward covers (empty = whole menu)
alter table public.restaurants
  add column if not exists referral_friend_items uuid[] not null default '{}',
  add column if not exists referral_referrer_items uuid[] not null default '{}';

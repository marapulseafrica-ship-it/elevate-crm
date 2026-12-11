// Customer referrals (Pro & Premium).
// A customer shares their link → a NEW friend checks in through it → the friend gets a welcome
// discount on their first order → once that order is completed, the referrer earns a reward.
import type { SupabaseClient } from "@supabase/supabase-js";
import { normaliseTier } from "@/lib/plans";

const BASE = process.env.NEXT_PUBLIC_BASE_URL ?? "https://elevate-crm-gamma.vercel.app";

export const REFERRAL_MONTHLY_CAP = 3;

export interface ReferralSettings {
  subscription_tier?: string | null;
  referral_enabled?: boolean | null;
  referral_friend_percent?: number | string | null;
  referral_referrer_percent?: number | string | null;
  referral_friend_items?: string[] | null;
  referral_referrer_items?: string[] | null;
}

/** Columns every caller must select for referrals to work. */
export const REFERRAL_COLUMNS =
  "subscription_tier, referral_enabled, referral_friend_percent, referral_referrer_percent, referral_friend_items, referral_referrer_items";

/** "any dish", "Margherita" or "Margherita, Pepperoni and 2 more" */
export async function dishScope(db: SupabaseClient, ids: string[] | null | undefined): Promise<string> {
  if (!ids?.length) return "any dish";
  const { data } = await db.from("menu_items").select("name").in("id", ids).eq("is_available", true);
  const names = (data ?? []).map((d: any) => d.name as string);
  if (names.length === 0) return "selected dishes";
  if (names.length <= 2) return names.join(" or ");
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
}

/** Referrals are a Pro & Premium feature, and the owner can switch them off. */
export function referralsOn(r: ReferralSettings | null | undefined): boolean {
  if (!r) return false;
  const tier = normaliseTier(r.subscription_tier);
  return (tier === "pro" || tier === "premium") && r.referral_enabled !== false;
}

export function referralLink(slug: string, code: string) {
  return `${BASE}/c/${slug}?ref=${encodeURIComponent(code)}`;
}

export function cleanCode(raw: unknown): string | null {
  const s = String(raw ?? "").trim().toUpperCase();
  return /^[A-Z0-9]{4,12}$/.test(s) ? s : null;
}

/** Personal invite details for a customer (creates their code the first time). */
export async function inviteFor(db: SupabaseClient, restaurant: ReferralSettings & { slug: string; name: string }, customerId: string) {
  if (!referralsOn(restaurant)) return null;
  const { data: code } = await db.rpc("ensure_referral_code", { p_customer_id: customerId });
  if (!code) return null;
  const link = referralLink(restaurant.slug, code as string);
  const friendPct = Number(restaurant.referral_friend_percent ?? 10);
  const youPct = Number(restaurant.referral_referrer_percent ?? 10);
  const [friendScope, referrerScope] = await Promise.all([
    dishScope(db, restaurant.referral_friend_items),
    dishScope(db, restaurant.referral_referrer_items),
  ]);
  const onWhat = friendScope === "any dish" ? "your first order" : `${friendScope} on your first order`;
  const shareText = `Join me at ${restaurant.name}! Check in with my link and get ${friendPct}% off ${onWhat}: ${link}`;
  return {
    code: code as string,
    link,
    friendPercent: friendPct,
    referrerPercent: youPct,
    friendScope,
    referrerScope,
    whatsappUrl: `https://wa.me/?text=${encodeURIComponent(shareText)}`,
  };
}

export type ReferralReward = { referralId: string; kind: "friend" | "referrer"; percent: number; items: string[] };

/**
 * The single best referral reward this customer can use on their next order, if any:
 *  - friend: welcome discount on their first order after being referred (pending or confirmed)
 *  - referrer: one reward per confirmed referral, used one at a time
 */
export async function availableReward(db: SupabaseClient, restaurant: ReferralSettings, customerId: string): Promise<ReferralReward | null> {
  if (!referralsOn(restaurant)) return null;
  const [{ data: asFriend }, { data: asReferrer }] = await Promise.all([
    db.from("customer_referrals").select("id")
      .eq("friend_id", customerId).in("status", ["pending", "confirmed"])
      .is("friend_reward_used_at", null).maybeSingle(),
    db.from("customer_referrals").select("id")
      .eq("referrer_id", customerId).eq("status", "confirmed")
      .is("referrer_reward_used_at", null).order("decided_at", { ascending: true }).limit(1),
  ]);
  const friendPct = Number(restaurant.referral_friend_percent ?? 10);
  const youPct = Number(restaurant.referral_referrer_percent ?? 10);
  const options: ReferralReward[] = [];
  if (asFriend) options.push({ referralId: asFriend.id, kind: "friend", percent: friendPct, items: restaurant.referral_friend_items ?? [] });
  if (asReferrer?.[0]) options.push({ referralId: asReferrer[0].id, kind: "referrer", percent: youPct, items: restaurant.referral_referrer_items ?? [] });
  options.sort((a, b) => b.percent - a.percent);
  return options[0] ?? null;
}

/** Atomically mark a reward as used so it can never be spent twice (returns false if already gone). */
export async function claimReward(db: SupabaseClient, reward: ReferralReward, orderId: string | null): Promise<boolean> {
  const usedCol = reward.kind === "friend" ? "friend_reward_used_at" : "referrer_reward_used_at";
  const orderCol = reward.kind === "friend" ? "friend_reward_order_id" : "referrer_reward_order_id";
  const { data } = await db.from("customer_referrals")
    .update({ [usedCol]: new Date().toISOString(), [orderCol]: orderId })
    .eq("id", reward.referralId).is(usedCol, null)
    .select("id");
  return (data ?? []).length > 0;
}

export async function releaseReward(db: SupabaseClient, reward: ReferralReward) {
  const usedCol = reward.kind === "friend" ? "friend_reward_used_at" : "referrer_reward_used_at";
  const orderCol = reward.kind === "friend" ? "friend_reward_order_id" : "referrer_reward_order_id";
  await db.from("customer_referrals").update({ [usedCol]: null, [orderCol]: null }).eq("id", reward.referralId);
}

/** Shown on the menu as an offer the customer can see and use. */
export function rewardAsPromo(reward: ReferralReward, restaurantId: string, scope = "any dish") {
  const on = scope === "any dish" ? "" : ` ${scope}`;
  return {
    id: `referral:${reward.referralId}`,
    restaurant_id: restaurantId,
    campaign_id: null,
    title: reward.kind === "friend" ? `Welcome gift: ${reward.percent}% off${on} (invited by a friend)` : `Thank-you reward: ${reward.percent}% off${on} for inviting a friend`,
    discount_type: "percent" as const,
    discount_value: reward.percent,
    eligible_segment: "all" as const,
    applicable_items: reward.items ?? [],
    expires_at: null,
    is_active: true,
    extracted_from: null,
    created_at: new Date().toISOString(),
  };
}

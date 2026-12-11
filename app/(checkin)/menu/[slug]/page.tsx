import { availableReward, rewardAsPromo, inviteFor, dishScope } from "@/lib/referrals";
import { currencyFor } from "@/lib/countries";
import { notFound, redirect } from "next/navigation";
import { verifyCheckinPass } from "@/lib/checkin-pass";
import { getOrCreateOptin } from "@/lib/optin";
import { createClient } from "@supabase/supabase-js";
import { MenuView } from "@/components/checkin/menu-view";
import type { MenuCategory, MenuItem, MenuPromotion } from "@/types/database";
import { getLiveCombos } from "@/lib/combos";
import { occasionEmoji } from "@/lib/occasions";
import { promoUsableNow, restaurantClock } from "@/lib/promo-rules";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

interface Props {
  params: { slug: string };
  searchParams: { t?: string };
}

export default async function MenuPage({ params, searchParams }: Props) {
  const { data: restaurant } = await supabaseAdmin
    .from("restaurants")
    .select("id, name, slug, logo_url, is_active, google_review_url, country, timezone, whatsapp_phone_number_id, whatsapp_access_token, whatsapp_app_secret, subscription_tier, referral_enabled, referral_friend_percent, referral_referrer_percent, referral_friend_items, referral_referrer_items")
    .eq("slug", params.slug)
    .single();

  if (!restaurant || !restaurant.is_active) notFound();

  // The menu is only for customers who checked in: the signed pass says who they are.
  const pass = verifyCheckinPass(searchParams.t, restaurant.id);
  if (!pass) redirect(`/c/${params.slug}`);

  const { data: customer } = await supabaseAdmin
    .from("customers_with_segment")
    .select("id, name, phone, segment, opted_in_whatsapp")
    .eq("id", pass.c)
    .eq("restaurant_id", restaurant.id)
    .maybeSingle();
  if (!customer) redirect(`/c/${params.slug}`);

  // Not opted in yet? Offer the WhatsApp opt-in on the menu too.
  const optin = customer.opted_in_whatsapp ? null : await getOrCreateOptin(supabaseAdmin, restaurant, customer.id);

  const [{ data: categories }, { data: items }, { data: promotions }] = await Promise.all([
    supabaseAdmin
      .from("menu_categories")
      .select("*")
      .eq("restaurant_id", restaurant.id)
      .order("sort_order"),
    supabaseAdmin
      .from("menu_items")
      .select("*")
      .eq("restaurant_id", restaurant.id)
      .eq("is_available", true)
      .order("sort_order"),
    supabaseAdmin
      .from("menu_promotions")
      .select("*")
      .eq("restaurant_id", restaurant.id)
      .eq("is_active", true),
  ]);

  // Dishes staff marked "sold out today" are hidden until tomorrow
  const todayLocal = new Intl.DateTimeFormat("en-CA", {
    timeZone: restaurant.timezone || (restaurant.country === "UG" ? "Africa/Kampala" : "Africa/Lusaka"),
    year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const inStock = (items ?? []).filter((i: any) => i.sold_out_on !== todayLocal);

  const customerName = customer.name ?? "Guest";
  const phone = customer.phone ?? "";
  const customerSegment = customer.segment ?? "new";

  // Campaigns this customer actually received (campaign offers are only for them)
  const { data: received } = await supabaseAdmin
    .from("campaign_logs")
    .select("campaign_id")
    .eq("customer_id", customer.id)
    .eq("restaurant_id", restaurant.id)
    .neq("status", "failed");
  const receivedCampaigns = new Set((received ?? []).map((r: any) => r.campaign_id));

  // Only send promotions that are live AND meant for this customer (same rules as the order API)
  const now = new Date().toISOString();
  const tz = restaurant.timezone || (restaurant.country === "UG" ? "Africa/Kampala" : "Africa/Lusaka");
  const { data: used } = await supabaseAdmin.from("order_promo_uses").select("promotion_id").eq("customer_id", customer.id);
  const ctx = {
    nowIso: now, clock: restaurantClock(tz), segment: customerSegment, receivedCampaigns,
    usedPromoIds: new Set((used ?? []).map((u: any) => u.promotion_id as string)),
  };
  const activePromos: any[] = (promotions ?? []).filter((p: any) => promoUsableNow(p, ctx));

  // Referral reward (welcome gift for an invited friend, or a thank-you for inviting one).
  // Shown like any other offer; the order API applies the same reward and marks it used.
  const reward = await availableReward(supabaseAdmin, restaurant, customer.id);
  const rewardScope = reward ? await dishScope(supabaseAdmin, reward.items) : "any dish";
  if (reward) activePromos.push(rewardAsPromo(reward, restaurant.id, rewardScope));
  const invite = await inviteFor(supabaseAdmin, restaurant, customer.id);

  const combos = await getLiveCombos(supabaseAdmin, restaurant.id, tz);
  // Holiday / seasonal offers get a banner at the top of the menu
  const seasonal = activePromos
    .filter((p: any) => p.occasion)
    .map((p: any) => ({ id: p.id, title: p.title as string, emoji: occasionEmoji(p.occasion), until: p.expires_at as string | null }));
  if (reward) seasonal.unshift({ id: `referral:${reward.referralId}`, title: rewardAsPromo(reward, restaurant.id, rewardScope).title + " — this order", emoji: "🎁", until: null });
  // Happy hour / flash sale banners (flash sale shows a countdown)
  const timed = activePromos
    .filter((p: any) => p.kind === "happy_hour" || p.kind === "flash_sale")
    .map((p: any) => ({
      id: p.id, kind: p.kind as "happy_hour" | "flash_sale", title: p.title as string,
      endsAt: p.kind === "flash_sale" ? (p.expires_at as string | null) : null,
      untilTime: p.kind === "happy_hour" ? (p.end_time as string | null)?.slice(0, 5) ?? null : null,
      onePerCustomer: !!p.one_per_customer,
    }));

  return (
    <MenuView
      combos={combos}
      seasonal={seasonal}
      timed={timed}
      currency={currencyFor(restaurant.country)}
      restaurantName={restaurant.name}
      logoUrl={restaurant.logo_url}
      slug={params.slug}
      restaurantId={restaurant.id}
      googleReviewUrl={restaurant.google_review_url ?? null}
      customerName={customerName}
      phone={phone}
      categories={(categories ?? []) as MenuCategory[]}
      items={inStock as MenuItem[]}
      promotions={activePromos as MenuPromotion[]}
      customerSegment={customerSegment}
      pass={searchParams.t!}
      optinLink={optin?.link ?? null}
      invite={invite}
    />
  );
}

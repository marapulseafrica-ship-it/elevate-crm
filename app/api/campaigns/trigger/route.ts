import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { inngest } from "@/inngest/client";
import { getCurrentRestaurant } from "@/lib/queries/restaurant";
import { isSubscriptionExpired } from "@/lib/subscription";
import { emailReady } from "@/lib/restaurant-email";
import { audienceAllowed, typeAllowed } from "@/lib/campaign-options";
import { isSuperAdmin } from "@/lib/plans";
import { createClient as createServerClient } from "@/lib/supabase/server";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: NextRequest) {
  // Only the signed-in owner of the campaign's restaurant can start it
  const restaurant = await getCurrentRestaurant();
  if (!restaurant) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { campaignId } = body;
  if (!campaignId) {
    return NextResponse.json({ error: "campaignId required" }, { status: 400 });
  }

  // Fetch the campaign
  const { data: campaign, error } = await supabaseAdmin
    .from("campaigns")
    .select("id, name, scheduled_at, ends_at, status, restaurant_id, message_body, audience_segment, campaign_type, channel, email_subject, custom_filter")
    .eq("id", campaignId)
    .single();

  if (error || !campaign || campaign.restaurant_id !== restaurant.id) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  }

  // Any rejection below cancels the campaign so it never counts against the monthly limit
  const reject = async (error: string, status = 400) => {
    await supabaseAdmin.from("campaigns").update({ status: "cancelled" }).eq("id", campaignId);
    return NextResponse.json({ error }, { status });
  };

  if (isSubscriptionExpired(restaurant)) {
    return NextResponse.json({ error: "Your subscription has expired. Renew in Billing to send campaigns." }, { status: 402 });
  }

  // Targeted groups and extra campaign types depend on the plan
  const { data: { user } } = await createServerClient().auth.getUser();
  if (!isSuperAdmin(user?.email)) {
    const tier = restaurant.subscription_tier ?? "basic";
    if (!audienceAllowed(tier, campaign.audience_segment)) {
      return reject("Sending to this customer group needs a higher plan. Upgrade in Billing.", 403);
    }
    if (!typeAllowed(tier, campaign.campaign_type)) {
      return reject("This campaign type needs a higher plan. Upgrade in Billing.", 403);
    }
  }

  if (campaign.channel && campaign.channel !== "whatsapp" && !emailReady(restaurant as any)) {
    return reject("Connect your Resend account in Settings before sending by email.");
  }

  if (!["scheduled", "draft"].includes(campaign.status)) {
    return NextResponse.json({ error: "Campaign is not in a sendable state" }, { status: 409 });
  }

  // Optional menu offer attached in the campaign builder. It goes live now but is only
  // visible/usable by customers who actually receive this campaign, until it ends.
  const offer = body?.offer;
  const kind: "standard" | "happy_hour" | "flash_sale" =
    campaign.campaign_type === "happy_hour" ? "happy_hour" : campaign.campaign_type === "flash_sale" ? "flash_sale" : "standard";
  if (kind !== "standard" && !offer) {
    return reject(kind === "happy_hour" ? "A Happy Hour needs a discount on selected meals." : "A Flash Sale needs a discount on selected meals.");
  }
  let timing: Record<string, any> = { kind, one_per_customer: false, starts_at: null, days_of_week: null, start_time: null, end_time: null };
  const nowIso = new Date().toISOString();
  if (kind === "happy_hour") {
    const sch = offer?.schedule ?? {};
    const days: number[] = Array.isArray(sch.days) ? Array.from(new Set(sch.days.map(Number).filter((d: number) => d >= 0 && d <= 6))) : [];
    const hm = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!days.length || !hm.test(String(sch.start)) || !hm.test(String(sch.end)) || sch.start >= sch.end) {
      return reject("Set the happy hour days and a start time before the end time.");
    }
    // No two happy hours at overlapping days & times
    const { data: others } = await supabaseAdmin.from("menu_promotions")
      .select("title, days_of_week, start_time, end_time, expires_at").eq("restaurant_id", restaurant.id)
      .eq("kind", "happy_hour").eq("is_active", true).neq("campaign_id", campaignId);
    const clash = (others ?? []).find((o: any) =>
      (!o.expires_at || o.expires_at > nowIso) &&
      (o.days_of_week ?? [0, 1, 2, 3, 4, 5, 6]).some((d: number) => days.includes(d)) &&
      String(o.start_time).slice(0, 5) < sch.end && sch.start < String(o.end_time).slice(0, 5));
    if (clash) return reject(`Another happy hour ("${clash.title}") already runs at overlapping days and times. Change the times or end that one first.`, 409);
    timing = { ...timing, days_of_week: days, start_time: sch.start, end_time: sch.end, starts_at: campaign.scheduled_at };
  }
  // Normal campaigns (and happy hours) run at least 3 days — short sales are Flash Sales (Premium)
  if (kind !== "flash_sale") {
    const start = new Date(campaign.scheduled_at ?? nowIso).getTime();
    const end = campaign.ends_at ? new Date(campaign.ends_at).getTime() : 0;
    if (end - start < 3 * 24 * 3600 * 1000 - 60 * 1000) {
      return reject("Campaigns run for at least 3 days. For a short sale, use a Flash Sale (Premium).");
    }
  }
  if (kind === "flash_sale") {
    const start = new Date(campaign.scheduled_at ?? nowIso).getTime();
    const end = campaign.ends_at ? new Date(campaign.ends_at).getTime() : 0;
    if (!(end > start) || end - start > 48 * 3600 * 1000) return reject("A flash sale must last between 1 and 48 hours.");
    // Only one flash sale at a time
    const { data: others } = await supabaseAdmin.from("menu_promotions")
      .select("title, starts_at, expires_at").eq("restaurant_id", restaurant.id)
      .eq("kind", "flash_sale").eq("is_active", true).neq("campaign_id", campaignId);
    const clash = (others ?? []).find((o: any) =>
      new Date(o.expires_at ?? 0).getTime() > start && new Date(o.starts_at ?? 0).getTime() < end);
    if (clash) return reject(`Another flash sale ("${clash.title}") is running at that time. Only one flash sale can run at once.`, 409);
    timing = { ...timing, one_per_customer: true, starts_at: campaign.scheduled_at };
  }
  if (offer) {
    const type = offer.type === "fixed" ? "fixed" : "percent";
    const value = Number(offer.value);
    if (!(value > 0) || (type === "percent" && value > 90)) {
      return reject("The offer needs a discount above 0 (max 90%).");
    }
    let itemIds: string[] = [];
    if (!offer.wholeMenu) {
      const wanted = Array.isArray(offer.itemIds) ? offer.itemIds.map(String).slice(0, 500) : [];
      const { data: owned } = await supabaseAdmin
        .from("menu_items").select("id").eq("restaurant_id", restaurant.id).in("id", wanted.length ? wanted : ["00000000-0000-0000-0000-000000000000"]);
      itemIds = (owned ?? []).map((r: any) => r.id);
      if (itemIds.length === 0) {
        return reject("Pick at least one dish for the offer, or choose Whole menu.");
      }
    }
    const { data: existingPromo } = await supabaseAdmin
      .from("menu_promotions").select("id").eq("campaign_id", campaignId).maybeSingle();
    const promo = {
      restaurant_id: restaurant.id,
      campaign_id: campaignId,
      title: String(campaign.name ?? "Campaign offer").slice(0, 120),
      discount_type: type,
      discount_value: value,
      eligible_segment: "all",          // campaign offers are gated by who received the campaign
      expires_at: campaign.ends_at ?? null,
      applicable_items: itemIds,        // empty = whole menu
      is_active: true,
      extracted_from: String(campaign.message_body ?? "").slice(0, 200),
      ...timing,
    };
    const { error: promoErr } = existingPromo
      ? await supabaseAdmin.from("menu_promotions").update(promo).eq("id", existingPromo.id)
      : await supabaseAdmin.from("menu_promotions").insert(promo);
    if (promoErr) {
      return reject("Could not save the menu offer: " + promoErr.message, 500);
    }
  }

  const scheduledAt = campaign.scheduled_at
    ? new Date(campaign.scheduled_at).getTime()
    : Date.now();

  // Send event to Inngest — delayed if scheduled for the future
  await inngest.send({
    name: "campaign/send",
    data: { campaignId },
    ts: scheduledAt,
  });

  return NextResponse.json({ ok: true, scheduledAt: new Date(scheduledAt).toISOString() });
}

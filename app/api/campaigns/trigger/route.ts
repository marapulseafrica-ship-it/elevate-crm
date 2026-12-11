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
    .select("id, name, scheduled_at, ends_at, status, restaurant_id, message_body, audience_segment, campaign_type, channel, email_subject")
    .eq("id", campaignId)
    .single();

  if (error || !campaign || campaign.restaurant_id !== restaurant.id) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  }

  if (isSubscriptionExpired(restaurant)) {
    return NextResponse.json({ error: "Your subscription has expired. Renew in Billing to send campaigns." }, { status: 402 });
  }

  // Targeted groups and extra campaign types depend on the plan
  const { data: { user } } = await createServerClient().auth.getUser();
  if (!isSuperAdmin(user?.email)) {
    const tier = restaurant.subscription_tier ?? "basic";
    if (!audienceAllowed(tier, campaign.audience_segment)) {
      return NextResponse.json({ error: "Sending to this customer group needs a higher plan. Upgrade in Billing." }, { status: 403 });
    }
    if (!typeAllowed(tier, campaign.campaign_type)) {
      return NextResponse.json({ error: "This campaign type needs a higher plan. Upgrade in Billing." }, { status: 403 });
    }
  }

  if (campaign.channel && campaign.channel !== "whatsapp" && !emailReady(restaurant as any)) {
    return NextResponse.json({ error: "Connect your Resend account in Settings before sending by email." }, { status: 400 });
  }

  if (!["scheduled", "draft"].includes(campaign.status)) {
    return NextResponse.json({ error: "Campaign is not in a sendable state" }, { status: 409 });
  }

  // Optional menu offer attached in the campaign builder. It goes live now but is only
  // visible/usable by customers who actually receive this campaign, until it ends.
  const offer = body?.offer;
  if (offer) {
    const type = offer.type === "fixed" ? "fixed" : "percent";
    const value = Number(offer.value);
    if (!(value > 0) || (type === "percent" && value > 90)) {
      return NextResponse.json({ error: "The offer needs a discount above 0 (max 90%)." }, { status: 400 });
    }
    let itemIds: string[] = [];
    if (!offer.wholeMenu) {
      const wanted = Array.isArray(offer.itemIds) ? offer.itemIds.map(String).slice(0, 500) : [];
      const { data: owned } = await supabaseAdmin
        .from("menu_items").select("id").eq("restaurant_id", restaurant.id).in("id", wanted.length ? wanted : ["00000000-0000-0000-0000-000000000000"]);
      itemIds = (owned ?? []).map((r: any) => r.id);
      if (itemIds.length === 0) {
        return NextResponse.json({ error: "Pick at least one dish for the offer, or choose Whole menu." }, { status: 400 });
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
    };
    const { error: promoErr } = existingPromo
      ? await supabaseAdmin.from("menu_promotions").update(promo).eq("id", existingPromo.id)
      : await supabaseAdmin.from("menu_promotions").insert(promo);
    if (promoErr) {
      return NextResponse.json({ error: "Could not save the menu offer: " + promoErr.message }, { status: 500 });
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

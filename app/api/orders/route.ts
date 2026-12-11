import { availableReward, claimReward, releaseReward, type ReferralReward } from "@/lib/referrals";
import { currencyFor } from "@/lib/countries";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sendEmail } from "@/lib/email";
import { verifyCheckinPass } from "@/lib/checkin-pass";
import { getLiveCombos } from "@/lib/combos";
import { promoUsableNow, restaurantClock } from "@/lib/promo-rules";

const MAX_ORDERS_PER_HOUR = 6;

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL ?? "https://elevate-crm-gamma.vercel.app";

interface OrderItemInput {
  menu_item_id?: string;
  combo_id?: string;   // a combo deal / family package
  qty: number;
}

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
  }

  const { pass: passToken, slug, table_number, items, notes } = body ?? {};


  if (!slug || !table_number?.trim() || !Array.isArray(items) || items.length === 0) {
    return NextResponse.json(
      { success: false, error: "Table number and at least one item are required" },
      { status: 400 }
    );
  }

  // Resolve restaurant by slug
  const { data: restaurant } = await supabaseAdmin
    .from("restaurants")
    .select("id, name, email, notification_preferences, country, timezone, subscription_tier, referral_enabled, referral_friend_percent, referral_referrer_percent, referral_friend_items, referral_referrer_items")
    .eq("slug", slug)
    .eq("is_active", true)
    .single();
  const currency = currencyFor(restaurant?.country);

  if (!restaurant) {
    return NextResponse.json({ success: false, error: "Restaurant not found" }, { status: 404 });
  }

  // Only customers who checked in (signed pass) can order; name and phone come from our records
  const pass = verifyCheckinPass(passToken, restaurant.id);
  if (!pass) {
    return NextResponse.json({ success: false, error: "Please check in again to place an order." }, { status: 401 });
  }
  const { data: customer } = await supabaseAdmin
    .from("customers_with_segment")
    .select("id, name, phone, segment")
    .eq("id", pass.c)
    .eq("restaurant_id", restaurant.id)
    .maybeSingle();
  if (!customer) {
    return NextResponse.json({ success: false, error: "Please check in again to place an order." }, { status: 401 });
  }
  const customer_name: string = customer.name ?? "Guest";
  const phone: string = customer.phone ?? "";

  // Stop prank/spam ordering
  const { count: recentOrders } = await supabaseAdmin
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("customer_id", customer.id)
    .gte("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString());
  if ((recentOrders ?? 0) >= MAX_ORDERS_PER_HOUR) {
    return NextResponse.json({ success: false, error: "You've placed several orders already. Please ask a staff member for help." }, { status: 429 });
  }

  // Offers this customer may use (same rules as the menu): restaurant promotions for their group,
  // plus campaign offers from campaigns they actually received. Never trust the browser's choice.
  const nowIso = new Date().toISOString();
  const [{ data: livePromos }, { data: received }, { data: usedPromos }] = await Promise.all([
    supabaseAdmin
      .from("menu_promotions")
      .select("id, expires_at, starts_at, eligible_segment, campaign_id, discount_type, discount_value, applicable_items, kind, days_of_week, start_time, end_time, one_per_customer")
      .eq("restaurant_id", restaurant.id)
      .eq("is_active", true),
    supabaseAdmin
      .from("campaign_logs").select("campaign_id")
      .eq("customer_id", customer.id).eq("restaurant_id", restaurant.id).neq("status", "failed"),
    supabaseAdmin.from("order_promo_uses").select("promotion_id").eq("customer_id", customer.id),
  ]);
  const receivedCampaigns = new Set((received ?? []).map((r: any) => r.campaign_id as string));
  const tzForPromos = (restaurant as any).timezone || (restaurant.country === "UG" ? "Africa/Kampala" : "Africa/Lusaka");
  // Same rules as the menu: dates, happy-hour hours, flash sale one-use, campaign recipients, customer group
  const usablePromos = (livePromos ?? []).filter((p: any) => promoUsableNow(p, {
    nowIso, clock: restaurantClock(tzForPromos), segment: customer.segment ?? "new", receivedCampaigns,
    usedPromoIds: new Set((usedPromos ?? []).map((u: any) => u.promotion_id as string)),
  }));
  // Referral reward (friend's welcome gift or referrer's thank-you). Reserved now so two
  // orders at the same moment can't both use it; released again if it ends up saving nothing.
  let referral: ReferralReward | null = await availableReward(supabaseAdmin, restaurant, customer.id);
  if (referral && !(await claimReward(supabaseAdmin, referral, null))) referral = null;
  let referralSavings = 0;

  const bestPrice = (price: number, itemId: string): { price: number; promoId: string | null } => {
    let out = { price, promoId: null as string | null };
    // Offers never stack: the referral reward is just one more candidate for the best single price
    if (referral && (referral.items.length === 0 || referral.items.includes(itemId))) {
      const r = Math.round(price * (1 - referral.percent / 100) * 100) / 100;
      if (r < out.price) out = { price: r, promoId: "referral" };
    }
    for (const p of usablePromos as any[]) {
      const items: string[] = p.applicable_items ?? [];
      if (items.length > 0 && !items.includes(itemId)) continue;
      const v = Number(p.discount_value);
      const discounted = p.discount_type === "percent" ? price * (1 - v / 100) : Math.max(0, price - v);
      const rounded = Math.round(discounted * 100) / 100;
      if (rounded < out.price) out = { price: rounded, promoId: p.id };
    }
    return out;
  };
  const savingsByPromo = new Map<string, number>();

  // Find the most recent active campaign this customer was attributed to (within last 24 h).
  // This links the order to the campaign that drove the visit.
  let attributedCampaignId: string | null = null;
  if (customer?.id) {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const now = new Date().toISOString();
    const { data: recentAttrs } = await supabaseAdmin
      .from("campaign_attributions")
      .select("campaign_id, attributed_at, campaigns!inner(ends_at, restaurant_id)")
      .eq("customer_id", customer.id)
      .eq("restaurant_id", restaurant.id)
      .gte("attributed_at", since)
      .order("attributed_at", { ascending: false })
      .limit(10);

    // Pick the attribution whose campaign is still active
    const active = (recentAttrs ?? []).find((a: any) => {
      const endsAt = a.campaigns?.ends_at;
      return !endsAt || endsAt > now;
    });
    attributedCampaignId = active?.campaign_id ?? null;
  }

  // Fetch menu item prices from DB — never trust client prices
  const dishInputs = (items as OrderItemInput[]).filter((i) => i.menu_item_id);
  const comboInputs = (items as OrderItemInput[]).filter((i) => i.combo_id);
  const itemIds: string[] = dishInputs.map((i) => i.menu_item_id!);
  const { data: menuItems } = itemIds.length
    ? await supabaseAdmin.from("menu_items").select("id, name, price, is_available, sold_out_on").eq("restaurant_id", restaurant.id).in("id", itemIds)
    : { data: [] as any[] };

  const itemMap = new Map((menuItems ?? []).map((m: any) => [m.id, m]));

  // Build order line items and compute total
  const lineItems: { menu_item_id: string | null; combo_id?: string | null; item_name: string; item_price: number; quantity: number; subtotal: number }[] = [];
  let totalAmount = 0;

  // Combo deals: must be live right now (dates, days, lunch hours); price comes from the database
  if (comboInputs.length) {
    const tz = (restaurant as any).timezone || (restaurant.country === "UG" ? "Africa/Kampala" : "Africa/Lusaka");
    const live = new Map((await getLiveCombos(supabaseAdmin, restaurant.id, tz)).map((c) => [c.id, c]));
    for (const input of comboInputs) {
      const combo = live.get(String(input.combo_id));
      if (!combo) continue;
      const qty = Math.max(1, Math.min(20, Math.floor(input.qty)));
      const subtotal = combo.price * qty;
      totalAmount += subtotal;
      lineItems.push({ menu_item_id: null, combo_id: combo.id, item_name: `Combo: ${combo.name} (${combo.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")})`, item_price: combo.price, quantity: qty, subtotal });
    }
  }

  for (const input of dishInputs) {
    const menuItem: any = itemMap.get(input.menu_item_id!);
    if (!menuItem || !menuItem.is_available) continue;
    if (menuItem.sold_out_on && menuItem.sold_out_on === new Intl.DateTimeFormat("en-CA", {
      timeZone: (restaurant as any).timezone || (restaurant.country === "UG" ? "Africa/Kampala" : "Africa/Lusaka"),
      year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())) continue; // sold out today
    const qty = Math.max(1, Math.floor(input.qty));
    // Best offer this customer is entitled to for this dish
    const { price: unitPrice, promoId } = bestPrice(Number(menuItem.price), menuItem.id);
    if (promoId === "referral") referralSavings += (Number(menuItem.price) - unitPrice) * qty;
    else if (promoId) savingsByPromo.set(promoId, (savingsByPromo.get(promoId) ?? 0) + (Number(menuItem.price) - unitPrice) * qty);
    const subtotal = unitPrice * qty;
    totalAmount += subtotal;
    lineItems.push({
      menu_item_id: menuItem.id,
      item_name: menuItem.name,
      item_price: unitPrice,
      quantity: qty,
      subtotal,
    });
  }

  if (lineItems.length === 0) {
    if (referral) await releaseReward(supabaseAdmin, referral);
    return NextResponse.json({ success: false, error: "All selected items are unavailable" }, { status: 400 });
  }

  // Record the offer that saved the most on this order (for Promo ROI)
  const promotion_id = Array.from(savingsByPromo.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  // Insert order
  const { data: order, error: orderErr } = await supabaseAdmin
    .from("orders")
    .insert({
      restaurant_id: restaurant.id,
      customer_id: customer?.id ?? null,
      customer_name: customer_name.trim(),
      table_number: table_number.trim(),
      total_amount: totalAmount,
      notes: notes?.trim() || null,
      status: "pending",
      promotion_id: promotion_id ?? null,
      campaign_id: attributedCampaignId,
    })
    .select("id")
    .single();

  if (orderErr || !order) {
    if (referral) await releaseReward(supabaseAdmin, referral);
    return NextResponse.json({ success: false, error: "Could not save order" }, { status: 500 });
  }

  // Keep the referral reward only if it actually lowered a price on this order
  if (referral) {
    if (referralSavings > 0) {
      const orderCol = referral.kind === "friend" ? "friend_reward_order_id" : "referrer_reward_order_id";
      await supabaseAdmin.from("customer_referrals").update({ [orderCol]: order.id }).eq("id", referral.referralId);
    } else {
      await releaseReward(supabaseAdmin, referral);
    }
  }

  // Insert order items
  await supabaseAdmin.from("order_items").insert(
    lineItems.map((li) => ({ ...li, order_id: order.id }))
  );
  // Remember every offer used on this order (flash sales are one order per customer)
  if (savingsByPromo.size) {
    await supabaseAdmin.from("order_promo_uses").insert(
      Array.from(savingsByPromo.keys()).map((promotion_id) => ({ order_id: order.id, promotion_id, customer_id: customer.id }))
    );
  }

  // In-app notification
  const itemsSummary = lineItems.map((li) => `${li.item_name} ×${li.quantity}`).join(", ");
  await supabaseAdmin.from("notifications").insert({
    restaurant_id: restaurant.id,
    type: "new_order",
    title: `New order — Table ${table_number.trim()}`,
    body: `${customer_name.trim()} ordered: ${itemsSummary} · ${currency} ${totalAmount.toFixed(2)}`,
    is_read: false,
  });

  // Email notification (if enabled)
  const prefs = (restaurant.notification_preferences ?? {}) as Record<string, boolean>;
  if (prefs.notify_via_email !== false && prefs.email_on_order !== false) {
    const itemsHtml = lineItems
      .map((li) => `<tr><td style="padding:4px 8px;">${li.item_name}</td><td style="padding:4px 8px;text-align:center;">${li.quantity}</td><td style="padding:4px 8px;text-align:right;">${currency} ${li.subtotal.toFixed(2)}</td></tr>`)
      .join("");
    await sendEmail(
      restaurant.email,
      `New Order — Table ${table_number.trim()} at ${restaurant.name}`,
      `<div style="font-family:sans-serif;max-width:520px;margin:auto;padding:32px 16px;">
        <h2 style="color:#1e293b;margin-bottom:4px;">New Order</h2>
        <p style="color:#64748b;font-size:14px;margin-bottom:24px;">${restaurant.name}</p>
        <table style="width:100%;border-collapse:collapse;font-size:14px;">
          <thead><tr style="border-bottom:2px solid #e2e8f0;">
            <th style="text-align:left;padding:6px 8px;color:#64748b;">Item</th>
            <th style="text-align:center;padding:6px 8px;color:#64748b;">Qty</th>
            <th style="text-align:right;padding:6px 8px;color:#64748b;">Amount</th>
          </tr></thead>
          <tbody>${itemsHtml}</tbody>
          <tfoot><tr style="border-top:2px solid #e2e8f0;">
            <td colspan="2" style="padding:8px;font-weight:600;">Total</td>
            <td style="padding:8px;text-align:right;font-weight:700;color:#f97316;">${currency} ${totalAmount.toFixed(2)}</td>
          </tr></tfoot>
        </table>
        <div style="margin-top:20px;padding:12px 16px;background:#f8fafc;border-radius:8px;font-size:14px;">
          <strong>Customer:</strong> ${customer_name.trim()}<br/>
          <strong>Table:</strong> ${table_number.trim()}${notes ? `<br/><strong>Notes:</strong> ${notes.trim()}` : ""}
        </div>
        <a href="${BASE_URL}/menu" style="display:inline-block;margin-top:24px;padding:12px 24px;background:#f97316;color:#fff;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px;">View Orders →</a>
      </div>`
    );
  }

  return NextResponse.json({
    success: true,
    order_id: order.id,
    total_amount: totalAmount,
    items_count: lineItems.length,
  });
}

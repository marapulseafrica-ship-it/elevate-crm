import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { PLANS, getMonthsForPlan, setupFeeUsd, type PlanTier } from "@/lib/plans";
import { sendEmail } from "@/lib/email";
import { getCurrentRestaurant } from "@/lib/queries/restaurant";
import { convertUsd } from "@/lib/fx";
import { formatMoney, getCountry } from "@/lib/countries";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL ?? "https://elevate-crm-gamma.vercel.app";
const ADMIN_URL = process.env.ADMIN_DASHBOARD_URL ?? "https://elevate-admin.vercel.app";
const SUPER_ADMIN_EMAIL = process.env.NEXT_PUBLIC_SUPER_ADMIN_EMAIL ?? "danielkimara7@gmail.com";

export async function POST(req: NextRequest) {
  const owner = await getCurrentRestaurant();
  if (!owner) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const { plan, restaurantId: requestedId, customerTxId, renewalPhone, consentGiven } = await req.json();
  if (requestedId && requestedId !== owner.id) {
    return NextResponse.json({ error: "You can only pay for your own restaurant" }, { status: 403 });
  }
  const restaurantId = owner.id;

  if (!plan || !customerTxId) {
    return NextResponse.json({ error: "plan, restaurantId, and customerTxId are required" }, { status: 400 });
  }

  const isSetup = plan === "setup_fee";
  const planConfig = isSetup
    ? { name: "setup_fee", label: "WhatsApp & email setup", price: `$${setupFeeUsd(owner.country)}` }
    : PLANS[plan as PlanTier];
  if (!planConfig) {
    return NextResponse.json({ error: "Invalid plan" }, { status: 400 });
  }

  const reference = `ELEV-${restaurantId.slice(0, 8).toUpperCase()}`;
  // Price always comes from the server (setup fee: $25 Uganda, $50 Zambia)
  const priceUsd = isSetup ? setupFeeUsd(owner.country) : parseFloat(planConfig.price.replace("$", ""));
  // Get restaurant details (country decides the currency)
  const { data: restaurant } = await supabaseAdmin
    .from("restaurants")
    .select("name, email, country")
    .eq("id", restaurantId)
    .single();

  // Amount is always calculated here from today's live rate, never trusted from the browser
  const fx = await convertUsd(priceUsd, restaurant?.country);
  const amountLabel = formatMoney(fx.amount, fx.currency);

  // Insert pending payment record
  const { data: payment, error } = await supabaseAdmin.from("payments").insert({
    restaurant_id: restaurantId,
    plan,
    amount_usd: priceUsd,
    amount_zmw: fx.currency === "ZMW" ? fx.amount : null,
    amount_local: fx.amount,
    exchange_rate: fx.rate,
    currency: fx.currency,
    payment_method: getCountry(restaurant?.country).paymentMethod,
    flw_tx_ref: `${reference}-${Date.now()}`,
    customer_tx_id: customerTxId,
    renewal_phone: renewalPhone ?? null,
    auto_renew: !!(renewalPhone && consentGiven),
    consent_given_at: consentGiven ? new Date().toISOString() : null,
    status: "pending",
  }).select("id").single();

  if (error) {
    console.error("Payment insert error:", error);
    return NextResponse.json({ error: "Failed to record payment" }, { status: 500 });
  }

  // Email super admin
  if (SUPER_ADMIN_EMAIL) {
    await sendEmail(
      SUPER_ADMIN_EMAIL,
      `New payment request — ${restaurant?.name ?? restaurantId}`,
      `<div style="font-family:sans-serif;max-width:520px;margin:auto;padding:32px 16px;">
        <h2 style="color:#1e293b;margin-bottom:4px;">New Payment Request</h2>
        <p style="color:#64748b;font-size:13px;margin-bottom:20px;">Requires your approval</p>
        <table style="width:100%;font-size:14px;border-collapse:collapse;">
          <tr><td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Restaurant</td><td style="padding:8px 0;font-weight:600;text-align:right;border-bottom:1px solid #f1f5f9;">${restaurant?.name ?? restaurantId}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Plan</td><td style="padding:8px 0;font-weight:600;text-align:right;border-bottom:1px solid #f1f5f9;text-transform:capitalize;">${planConfig.label} — ${planConfig.price} ${(planConfig as any).priceNote ?? "one-time"}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Amount (${fx.currency})</td><td style="padding:8px 0;font-weight:600;text-align:right;border-bottom:1px solid #f1f5f9;">${amountLabel}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Reference</td><td style="padding:8px 0;font-weight:600;text-align:right;border-bottom:1px solid #f1f5f9;font-family:monospace;">${reference}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b;">Customer TX ID</td><td style="padding:8px 0;font-weight:600;text-align:right;font-family:monospace;">${customerTxId}</td></tr>
        </table>
        <a href="${ADMIN_URL}/payments" style="display:inline-block;margin-top:24px;padding:12px 24px;background:#7c3aed;color:#fff;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px;">Review &amp; Approve →</a>
      </div>`
    ).catch(console.error);
  }

  return NextResponse.json({ success: true, reference, paymentId: payment.id });
}

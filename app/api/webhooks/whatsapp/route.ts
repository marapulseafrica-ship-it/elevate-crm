import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { validMetaSignature, sendWhatsAppText } from "@/lib/whatsapp";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN ?? "elevate_crm_verify_2024";
const CODE_VALID_DAYS = 7;
const STOP_WORDS = ["stop", "unsubscribe", "stop all", "opt out", "optout", "cancel"];

/* ── GET — Meta webhook verification ────────────────────── */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode      = searchParams.get("hub.mode");
  const token     = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    return new NextResponse(challenge, { status: 200 });
  }
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

/* ── POST — delivery statuses + customer messages from Meta ── */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  let body: any;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const signature = req.headers.get("x-hub-signature-256");

  for (const entry of body?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const value = change?.value ?? {};
      const phoneNumberId = value?.metadata?.phone_number_id;
      if (!phoneNumberId) continue;

      // Which restaurant is this WhatsApp number?
      const { data: restaurant } = await supabase
        .from("restaurants")
        .select("id, name, whatsapp_phone_number_id, whatsapp_access_token, whatsapp_app_secret")
        .eq("whatsapp_phone_number_id", phoneNumberId)
        .maybeSingle();
      if (!restaurant) continue;

      // With an App Secret saved, every request must carry Meta's valid signature.
      const verified = !!restaurant.whatsapp_app_secret && validMetaSignature(raw, signature, restaurant.whatsapp_app_secret);
      if (restaurant.whatsapp_app_secret && !verified) {
        return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
      }

      // Only updates signed by Meta are trusted (delivery stats, opt-ins, STOP).
      // Without an App Secret saved, nothing here can be verified, so it is ignored.
      if (verified) {
        for (const status of value?.statuses ?? []) {
          await handleStatus(restaurant.id, status);
        }
        for (const message of value?.messages ?? []) {
          await handleIncoming(restaurant, message);
        }
      }
    }
  }

  return NextResponse.json({ ok: true });
}

/* ── Delivery status: each step counted once, never goes backwards ── */
const RANK: Record<string, number> = { pending: 0, sent: 1, delivered: 2, read: 3, failed: 4 };

async function handleStatus(restaurantId: string, status: any) {
  const messageId = status?.id;
  const newStatus: string = status?.status; // sent | delivered | read | failed
  if (!messageId || !(newStatus in RANK)) return;

  const tsField = ({ sent: "sent_at", delivered: "delivered_at", read: "read_at", failed: "failed_at" } as Record<string, string>)[newStatus];
  const counter = ({ delivered: "delivered_count", read: "read_count", failed: "failed_count" } as Record<string, string>)[newStatus];

  const { data: log } = await supabase
    .from("campaign_logs")
    .select("id, campaign_id, status, sent_at, delivered_at, read_at, failed_at")
    .eq("whatsapp_message_id", messageId)
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (!log) return;

  const alreadyRecorded = !!(log as any)[tsField];
  const update: Record<string, any> = { updated_at: new Date().toISOString() };
  if (!alreadyRecorded) update[tsField] = new Date().toISOString();
  if ((RANK[newStatus] ?? 0) > (RANK[log.status] ?? 0)) update.status = newStatus;
  if (newStatus === "failed") update.error_message = status?.errors?.[0]?.title ?? "Unknown error";

  await supabase.from("campaign_logs").update(update).eq("id", log.id);

  // Count each step once. "Read" also implies delivered (Meta can skip the delivered event).
  if (!alreadyRecorded && counter) {
    await supabase.rpc("increment_campaign_counter", { p_campaign_id: log.campaign_id, p_field: counter });
    if (newStatus === "read" && !log.delivered_at) {
      await supabase.from("campaign_logs").update({ delivered_at: new Date().toISOString() }).eq("id", log.id);
      await supabase.rpc("increment_campaign_counter", { p_campaign_id: log.campaign_id, p_field: "delivered_count" });
    }
  }
}

/* ── Customer messages ── */
async function handleIncoming(restaurant: any, message: any) {
  const fromDigits = String(message?.from ?? "").replace(/\D/g, "");
  const text = String(message?.text?.body ?? message?.button?.text ?? "").trim();
  if (!fromDigits || !text) return;

  // STOP → unsubscribe this number from this restaurant's campaigns
  if (STOP_WORDS.includes(text.toLowerCase())) {
    const { data: customers } = await supabase
      .from("customers")
      .update({ opted_in_whatsapp: false })
      .eq("restaurant_id", restaurant.id)
      .eq("phone", `+${fromDigits}`)
      .select("id");
    if (customers?.length) {
      await sendWhatsAppText(restaurant, fromDigits, `You've been unsubscribed from ${restaurant.name} offers. Send START any time to subscribe again.`);
    }
    return;
  }

  // START → re-subscribe an existing customer who previously confirmed their number
  if (text.toLowerCase() === "start") {
    const { data: customers } = await supabase
      .from("customers")
      .update({ opted_in_whatsapp: true })
      .eq("restaurant_id", restaurant.id)
      .eq("phone", `+${fromDigits}`)
      .not("whatsapp_verified_at", "is", null)
      .select("id");
    if (customers?.length) {
      await sendWhatsAppText(restaurant, fromDigits, `Welcome back! You'll receive offers from ${restaurant.name} again. Reply STOP to unsubscribe.`);
    }
    return;
  }

  // Opt-in confirmation: "... Code: ABC123"
  const match = text.toUpperCase().match(/\b([A-HJ-NP-Z2-9]{6})\b\s*$/) ?? text.toUpperCase().match(/CODE[:\s]+([A-HJ-NP-Z2-9]{6})/);
  if (!match) return;
  const code = match[1];

  const { data: optin } = await supabase
    .from("whatsapp_optin_codes")
    .select("code, customer_id, created_at, used_at")
    .eq("code", code)
    .eq("restaurant_id", restaurant.id)
    .maybeSingle();
  if (!optin || optin.used_at) return;
  if (Date.now() - new Date(optin.created_at).getTime() > CODE_VALID_DAYS * 86400000) return;

  const { data: customer } = await supabase
    .from("customers")
    .select("id, name, phone")
    .eq("id", optin.customer_id)
    .maybeSingle();
  if (!customer) return;

  // The message must come from the same number the customer checked in with.
  if (customer.phone.replace(/\D/g, "") !== fromDigits) {
    await sendWhatsAppText(restaurant, fromDigits, `This code belongs to a different phone number. Please check in with your own number to get offers from ${restaurant.name}.`);
    return;
  }

  const now = new Date().toISOString();
  await supabase.from("customers").update({ opted_in_whatsapp: true, whatsapp_verified_at: now }).eq("id", customer.id);
  await supabase.from("whatsapp_optin_codes").update({ used_at: now }).eq("code", code);
  await sendWhatsAppText(
    restaurant,
    fromDigits,
    `Thanks ${customer.name?.split(" ")[0] ?? ""}! You're subscribed to offers from ${restaurant.name}. Reply STOP at any time to unsubscribe.`
  );
}

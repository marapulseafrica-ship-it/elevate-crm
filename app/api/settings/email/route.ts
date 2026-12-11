import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getCurrentRestaurant } from "@/lib/queries/restaurant";
import { checkResend, sendOne, fromHeader, campaignEmailHtml } from "@/lib/restaurant-email";

const db = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Save the restaurant's Resend settings (and check them), or send a test email
export async function POST(req: NextRequest) {
  const restaurant: any = await getCurrentRestaurant();
  if (!restaurant) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = await req.json().catch(() => ({}));

  if (body.action === "test") {
    if (!restaurant.resend_api_key || !restaurant.email_from_address) {
      return NextResponse.json({ error: "Save your Resend settings first." }, { status: 400 });
    }
    const to = String(body.to || restaurant.email || "").trim();
    if (!EMAIL.test(to)) return NextResponse.json({ error: "Enter an email address to send the test to." }, { status: 400 });
    const { error } = await sendOne(restaurant.resend_api_key, {
      from: fromHeader(restaurant, restaurant.name),
      to: [to],
      reply_to: restaurant.email_reply_to || undefined,
      subject: `Test email from ${restaurant.name}`,
      html: campaignEmailHtml({
        restaurantName: restaurant.name, logoUrl: restaurant.logo_url, customerName: "there",
        body: "This is a test of your email campaigns. If you can read this, your Resend setup works and your customers will receive your campaigns like this.",
        offerLine: "Example offer: 20% off all mains", unsubscribeUrl: "#",
      }),
    });
    if (error) return NextResponse.json({ error: `Resend said: ${error}` }, { status: 400 });
    await db().from("restaurants").update({ email_verified_at: new Date().toISOString() }).eq("id", restaurant.id);
    return NextResponse.json({ ok: true, message: `✓ Test email sent to ${to}. Check the inbox (and spam).` });
  }

  if (body.action === "disconnect") {
    await db().from("restaurants").update({ resend_api_key: null, email_verified_at: null }).eq("id", restaurant.id);
    return NextResponse.json({ ok: true, message: "Email campaigns turned off." });
  }

  const apiKey = String(body.apiKey ?? "").trim() || restaurant.resend_api_key;
  const fromAddress = String(body.fromAddress ?? "").trim().toLowerCase();
  const fromName = String(body.fromName ?? "").trim().slice(0, 60);
  const replyTo = String(body.replyTo ?? "").trim();
  if (!apiKey || !apiKey.startsWith("re_")) return NextResponse.json({ error: "Paste your Resend API key (it starts with re_)." }, { status: 400 });
  if (!EMAIL.test(fromAddress)) return NextResponse.json({ error: "Enter the address emails come from, e.g. offers@yourrestaurant.com" }, { status: 400 });
  if (/@(gmail|yahoo|hotmail|outlook|icloud)\./.test(fromAddress)) {
    return NextResponse.json({ error: "Gmail/Yahoo/Outlook addresses can't be used to send. Use an address on your own domain (verified in Resend)." }, { status: 400 });
  }
  if (replyTo && !EMAIL.test(replyTo)) return NextResponse.json({ error: "The reply-to address doesn't look right." }, { status: 400 });

  const check = await checkResend(apiKey, fromAddress);
  if (!check.ok) return NextResponse.json({ error: check.message }, { status: 400 });

  const { error } = await db().from("restaurants").update({
    resend_api_key: apiKey, email_from_address: fromAddress, email_from_name: fromName || null,
    email_reply_to: replyTo || null, email_verified_at: check.domainChecked ? new Date().toISOString() : null,
  }).eq("id", restaurant.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, message: check.message });
}

import { currencyFor } from "@/lib/countries";
import { createClient } from "@supabase/supabase-js";
import { inngest } from "../client";
import { sendEmail } from "@/lib/email";
import Anthropic from "@anthropic-ai/sdk";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! });

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL ?? "https://elevate-crm-gamma.vercel.app";

function esc(t: string) {
  return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

async function processSingleRestaurant(restaurant: any) {
  const currency = currencyFor(restaurant.country);
  const prefs = (restaurant.notification_preferences ?? {}) as Record<string, boolean>;
  if (prefs.notify_via_email === false) return;

  const DAY = 24 * 60 * 60 * 1000;
  const now = new Date();
  const periodStart = new Date(now.getTime() - 15 * DAY).toISOString();
  const prevStart   = new Date(now.getTime() - 30 * DAY).toISOString();
  const lapsedFrom  = new Date(now.getTime() - 90 * DAY).toISOString();
  const lapsedTo    = new Date(now.getTime() - 30 * DAY).toISOString();
  const rid = restaurant.id;
  const money = (n: number) => `${currency} ${Math.round(n).toLocaleString("en-US")}`;

  const [ordersNow, ordersPrev, visitsNow, visitsPrev, newCustomers, atRisk, dishes, campaigns] = await Promise.all([
    supabaseAdmin.from("orders").select("total_amount, campaign_id").eq("restaurant_id", rid).eq("status", "completed").gte("created_at", periodStart),
    supabaseAdmin.from("orders").select("total_amount").eq("restaurant_id", rid).eq("status", "completed").gte("created_at", prevStart).lt("created_at", periodStart),
    supabaseAdmin.from("visits").select("id", { count: "exact", head: true }).eq("restaurant_id", rid).gte("created_at", periodStart),
    supabaseAdmin.from("visits").select("id", { count: "exact", head: true }).eq("restaurant_id", rid).gte("created_at", prevStart).lt("created_at", periodStart),
    supabaseAdmin.from("customers").select("id", { count: "exact", head: true }).eq("restaurant_id", rid).gte("created_at", periodStart),
    // Regulars (2+ visits) who stopped coming 30–90 days ago: the people a win-back campaign can still save
    supabaseAdmin.from("customers").select("id", { count: "exact", head: true }).eq("restaurant_id", rid)
      .gte("total_visits", 2).lt("last_visit_date", lapsedTo).gte("last_visit_date", lapsedFrom),
    supabaseAdmin.rpc("get_menu_item_performance", { p_restaurant_id: rid, p_days: 15 }),
    supabaseAdmin.from("campaigns").select("id, name, sent_count, channel").eq("restaurant_id", rid)
      .eq("status", "completed").gte("completed_at", periodStart).order("completed_at", { ascending: false }).limit(5),
  ]);

  const sum = (rows: any[] | null) => (rows ?? []).reduce((s: number, o: any) => s + Number(o.total_amount ?? 0), 0);
  const totalNow = sum(ordersNow.data);
  const totalPrev = sum(ordersPrev.data);
  const revChange = totalPrev > 0 ? Math.round(((totalNow - totalPrev) / totalPrev) * 100) : null;
  const campaignRevenue = (ordersNow.data ?? []).filter((o: any) => o.campaign_id).reduce((s: number, o: any) => s + Number(o.total_amount ?? 0), 0);
  const checkinsNow = visitsNow.count ?? 0;
  const checkinsPrev = visitsPrev.count ?? 0;
  const atRiskCount = atRisk.count ?? 0;
  const items = (dishes.data ?? []) as any[];
  const top3 = items.filter((i) => Number(i.total_quantity) > 0).slice(0, 3).map((i) => `${i.item_name} (×${i.total_quantity})`);
  const unsoldCount = items.filter((i) => Number(i.total_quantity) === 0).length;

  // Campaign results: customers who came back after each campaign
  const campaignLines: string[] = [];
  let returnsTotal = 0;
  for (const c of campaigns.data ?? []) {
    const { count } = await supabaseAdmin.from("campaign_attributions").select("id", { count: "exact", head: true }).eq("campaign_id", c.id);
    returnsTotal += count ?? 0;
    campaignLines.push(`${c.name}: sent to ${c.sent_count ?? 0}, ${count ?? 0} came back`);
  }

  const winbackUrl = `${BASE_URL}/campaigns?preset=winback`;
  const prompt = `You are a practical business advisor writing a short bi-weekly summary for the owner of ${restaurant.name}, a restaurant in ${restaurant.country === "UG" ? "Uganda" : "Zambia"}.

Last 15 days vs the 15 days before:
- QR-menu revenue: ${money(totalNow)} (before: ${money(totalPrev)}${revChange != null ? `, ${revChange >= 0 ? "+" : ""}${revChange}%` : ""})
- Revenue from campaign customers: ${money(campaignRevenue)}
- Check-ins: ${checkinsNow} (before: ${checkinsPrev})
- New customers: ${newCustomers.count ?? 0}
- Regulars who stopped coming (2+ visits, last seen 30–90 days ago): ${atRiskCount}
- Campaigns sent: ${campaignLines.length ? campaignLines.join("; ") : "none"}
- Top dishes: ${top3.join(", ") || "no orders"}; dishes not ordered at all: ${unsoldCount}

Write 120-170 words: one short paragraph on how the fortnight went (use the numbers, be honest if things dropped), then exactly 3 bullet actions (•). ${atRiskCount > 0 ? `One action must be sending a win-back offer to the ${atRiskCount} lapsed regulars.` : ""} ${campaignLines.length === 0 ? "Point out that no campaign was sent." : ""} Address the owner as "you". Plain text, no headings.`;

  const message = await anthropic.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 450,
    messages: [{ role: "user", content: prompt }],
  });
  const aiSummary = (message.content[0] as any).text ?? "";

  const row = (label: string, value: string, color = "#1e293b") =>
    `<tr><td style="padding:5px 0;color:#64748b;">${label}</td><td style="text-align:right;font-weight:700;color:${color};">${value}</td></tr>`;

  await sendEmail(
    restaurant.email,
    `Your 2-week summary — ${restaurant.name}`,
    `<div style="font-family:sans-serif;max-width:560px;margin:auto;padding:32px 16px;">
      <h2 style="color:#1e293b;margin-bottom:4px;">Your 2-week summary</h2>
      <p style="color:#64748b;font-size:13px;margin-bottom:20px;">${esc(restaurant.name)} · ${now.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</p>
      <div style="background:#f8fafc;border-radius:8px;padding:16px 20px;margin-bottom:24px;">
        <table style="width:100%;font-size:14px;">
          ${row("QR-menu revenue", money(totalNow), "#f97316")}
          ${row("vs previous 2 weeks", revChange != null ? `${revChange >= 0 ? "+" : ""}${revChange}%` : "—", revChange == null ? "#64748b" : revChange >= 0 ? "#16a34a" : "#dc2626")}
          ${row("From campaign customers", money(campaignRevenue))}
          ${row("Check-ins", `${checkinsNow} (before: ${checkinsPrev})`)}
          ${row("New customers", String(newCustomers.count ?? 0))}
          ${row("Customers brought back by campaigns", String(returnsTotal))}
          ${row("Regulars who stopped coming", String(atRiskCount), atRiskCount > 0 ? "#dc2626" : "#1e293b")}
        </table>
      </div>
      <div style="font-size:14px;color:#334155;line-height:1.7;white-space:pre-line;">${esc(aiSummary)}</div>
      ${atRiskCount > 0 ? `<a href="${winbackUrl}" style="display:inline-block;margin-top:24px;margin-right:8px;padding:12px 20px;background:#16a34a;color:#fff;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px;">Send a win-back offer →</a>` : ""}
      <a href="${BASE_URL}/analytics" style="display:inline-block;margin-top:24px;padding:12px 20px;background:#f97316;color:#fff;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px;">View analytics →</a>
    </div>`
  );

  await supabaseAdmin.from("notifications").insert({
    restaurant_id: rid,
    type: "daily_digest",
    title: "2-week summary ready",
    body: `Revenue ${money(totalNow)}${revChange != null ? ` (${revChange >= 0 ? "+" : ""}${revChange}%)` : ""} · ${checkinsNow} check-ins · ${atRiskCount} regulars to win back`,
    is_read: false,
  });
}

export const biweeklySummary = inngest.createFunction(
  { id: "biweekly-summary", triggers: [{ cron: "TZ=Africa/Lusaka 0 8 1,15 * *" }] },
  async ({ step }: { step: any }) => {
    const restaurants = await step.run("get-restaurants", async () => {
      const { data } = await supabaseAdmin
        .from("restaurants")
        .select("id, name, email, notification_preferences, subscription_tier, country")
        .eq("is_active", true)
        .in("subscription_tier", ["pro", "premium"]);
      return data ?? [];
    });

    // Process in sequential batches of 10 — avoids hammering DB and Claude API
    // with 100 simultaneous requests at midnight
    const BATCH_SIZE = 10;
    for (let i = 0; i < restaurants.length; i += BATCH_SIZE) {
      const batch = restaurants.slice(i, i + BATCH_SIZE);
      const batchIndex = Math.floor(i / BATCH_SIZE) + 1;

      await step.run(`process-batch-${batchIndex}`, async () => {
        await Promise.all(batch.map((r: any) => processSingleRestaurant(r)));
      });
    }
  }
);

import { createClient } from "@supabase/supabase-js";
import { referralsOn, referralLink } from "@/lib/referrals";
import { inngest } from "../client";
import { sendEmail } from "@/lib/email";
import { campaignCompletedEmail } from "@/lib/email-templates";
import { sendBatch as sendEmailBatch, campaignEmailHtml, campaignEmailText, fromHeader, emailReady } from "@/lib/restaurant-email";
import { unsubscribeUrl } from "@/lib/unsubscribe";
import { currencyFor } from "@/lib/countries";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

interface Customer {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
}

interface Restaurant {
  id: string;
  name: string;
  email: string;
  whatsapp_phone_number_id: string;
  whatsapp_access_token: string;
  whatsapp_template_name: string;
  notification_preferences: Record<string, boolean> | null;
  logo_url?: string | null;
  country?: string | null;
  resend_api_key?: string | null;
  email_from_name?: string | null;
  email_from_address?: string | null;
  email_reply_to?: string | null;
  slug?: string;
  subscription_tier?: string | null;
  referral_enabled?: boolean | null;
}

// Email campaign batch: up to 100 per Resend request, through the restaurant's own Resend account
async function sendEmailCampaignBatch(
  customers: Customer[],
  restaurant: Restaurant,
  campaign: any,
  campaignId: string,
  offerLine: string | null,
  endsAt: string | null
): Promise<{ sent: number; failed: number }> {
  const now = new Date().toISOString();
  const rows: any[] = [];
  const done = await alreadyLogged(campaignId, "email", customers.map((c) => c.id));
  customers = customers.filter((c) => !done.has(c.id));
  const links = await referralLinks(restaurant, campaign, customers.map((c) => c.id));
  for (let i = 0; i < customers.length; i += 100) {
    const chunk = customers.slice(i, i + 100);
    const emails = chunk.map((c) => {
      const body = String(campaign.message_body)
        .replace(/\{\{referral_link\}\}/g, links.get(c.id) ?? "")
        .replace(/\{\{customer_name\}\}/g, c.name)
        .replace(/\{\{restaurant_name\}\}/g, restaurant.name);
      const unsub = unsubscribeUrl(c.id);
      return {
        from: fromHeader(restaurant as any, restaurant.name),
        to: [c.email!],
        reply_to: restaurant.email_reply_to || undefined,
        subject: (campaign.email_subject || campaign.name).replace(/\{\{customer_name\}\}/g, c.name),
        html: campaignEmailHtml({ restaurantName: restaurant.name, logoUrl: restaurant.logo_url, customerName: c.name, body, offerLine, endsAt, unsubscribeUrl: unsub }),
        text: campaignEmailText({ restaurantName: restaurant.name, customerName: c.name, body, offerLine, unsubscribeUrl: unsub }),
        headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      };
    });
    const { ids, error } = await sendEmailBatch(restaurant.resend_api_key!, emails);
    chunk.forEach((c, j) => rows.push({
      campaign_id: campaignId,
      customer_id: c.id,
      restaurant_id: campaign.restaurant_id,
      channel: "email",
      email_sent_to: c.email,
      phone_sent_to: c.phone,
      message_body: emails[j].text,
      status: ids[j] ? "sent" : "failed",
      email_message_id: ids[j],
      error_message: ids[j] ? null : error,
      sent_at: now,
    }));
    // Log each chunk straight away so a retry never re-sends it
    await supabaseAdmin.from("campaign_logs").insert(rows.slice(-chunk.length));
  }
  return { sent: rows.filter((r) => r.status === "sent").length, failed: rows.filter((r) => r.status === "failed").length };
}


// Customers this campaign already has a log for on this channel. If Inngest retries a step
// after a crash, these are skipped so nobody gets the same message twice.
async function alreadyLogged(campaignId: string, channel: "whatsapp" | "email", ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  let q = supabaseAdmin.from("campaign_logs").select("customer_id").eq("campaign_id", campaignId).in("customer_id", ids);
  q = channel === "email" ? q.eq("channel", "email") : q.or("channel.is.null,channel.eq.whatsapp");
  const { data } = await q;
  return new Set((data ?? []).map((r: any) => r.customer_id));
}


// "{{referral_link}}" in a message becomes each customer's own invite link (Pro/Premium).
// Without referrals on, the placeholder is simply removed.
async function referralLinks(restaurant: Restaurant, campaign: any, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!String(campaign.message_body ?? "").includes("{{referral_link}}") || !referralsOn(restaurant as any) || !restaurant.slug) return out;
  for (const id of ids) {
    const { data: code } = await supabaseAdmin.rpc("ensure_referral_code", { p_customer_id: id });
    if (code) out.set(id, referralLink(restaurant.slug, code as string));
  }
  return out;
}

async function sendWhatsAppMessage(
  customer: Customer,
  restaurant: Restaurant,
  campaignMessage: string
): Promise<string> {
  const res = await fetch(
    `https://graph.facebook.com/v18.0/${restaurant.whatsapp_phone_number_id}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${restaurant.whatsapp_access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: customer.phone,
        type: "template",
        template: {
          name: restaurant.whatsapp_template_name,
          language: { code: "en" },
          components: [
            {
              type: "body",
              parameters: [
                { type: "text", text: customer.name },
                { type: "text", text: restaurant.name },
                { type: "text", text: campaignMessage },
              ],
            },
          ],
        },
      }),
    }
  );

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`WhatsApp API error: ${err}`);
  }

  const data = await res.json();
  return data.messages?.[0]?.id ?? "";
}

// Sends to a batch of customers and bulk-inserts logs — one step per 500 customers
// so 10,000 customers = 20 steps instead of 10,000 steps
async function sendBatch(
  customers: Customer[],
  restaurant: Restaurant,
  campaign: any,
  campaignId: string
): Promise<{ sent: number; failed: number }> {
  const now = new Date().toISOString();
  const done = await alreadyLogged(campaignId, "whatsapp", customers.map((c) => c.id));
  const todo = customers.filter((c) => !done.has(c.id));
  const links = await referralLinks(restaurant, campaign, todo.map((c) => c.id));
  const results: any[] = [];

  // 20 at a time keeps well inside Meta's per-second limit
  for (let i = 0; i < todo.length; i += 20) {
  const part = await Promise.all(
    todo.slice(i, i + 20).map(async (customer) => {
      const renderedBody = campaign.message_body
        .replace(/\{\{referral_link\}\}/g, links.get(customer.id) ?? "")
        .replace(/\{\{customer_name\}\}/g, customer.name)
        .replace(/\{\{restaurant_name\}\}/g, restaurant.name);

      let whatsappMessageId = "";
      let status: "sent" | "failed" = "sent";
      let errorMessage: string | null = null;

      try {
        // Meta rejects template variables containing new lines, tabs or 4+ spaces
        const templateText = renderedBody.replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim();
        whatsappMessageId = await sendWhatsAppMessage(customer, restaurant, templateText);
      } catch (err: any) {
        status = "failed";
        errorMessage = err.message ?? "Unknown error";
      }

      return {
        campaign_id: campaignId,
        customer_id: customer.id,
        restaurant_id: campaign.restaurant_id,
        phone_sent_to: customer.phone,
        message_body: renderedBody,
        status,
        whatsapp_message_id: whatsappMessageId || null,
        error_message: errorMessage,
        sent_at: now,
      };
    })
  );
  // Logged right after each group is sent, so a retry skips them
  await supabaseAdmin.from("campaign_logs").insert(part);
  results.push(...part);
  }

  return {
    sent: results.filter((r) => r.status === "sent").length,
    failed: results.filter((r) => r.status === "failed").length,
  };
}

export const sendCampaign = inngest.createFunction(
  {
    id: "send-campaign",
    retries: 2,
    concurrency: { limit: 10 },
    triggers: [{ event: "campaign/send" }],
  },
  async ({ event, step }: { event: { data: { campaignId: string } }; step: any }) => {
    const { campaignId } = event.data;

    // 1. Fetch campaign and lock it to 'sending'
    const campaign = await step.run("lock-campaign", async () => {
      const { data: rows } = await supabaseAdmin
        .from("campaigns")
        .select("*")
        .eq("id", campaignId)
        .eq("status", "scheduled")
        .single();

      if (!rows) throw new Error(`Campaign ${campaignId} not found or not scheduled`);

      await supabaseAdmin
        .from("campaigns")
        .update({ status: "sending", started_at: new Date().toISOString() })
        .eq("id", campaignId);

      return rows;
    });

    // 2. Fetch restaurant credentials
    const restaurant = await step.run("get-restaurant", async () => {
      const { data } = await supabaseAdmin
        .from("restaurants")
        .select("id,name,slug,subscription_tier,referral_enabled,email,logo_url,country,whatsapp_phone_number_id,whatsapp_access_token,whatsapp_template_name,notification_preferences,resend_api_key,email_from_name,email_from_address,email_reply_to")
        .eq("id", campaign.restaurant_id)
        .single();
      if (!data) throw new Error("Restaurant not found");
      return data as Restaurant;
    });

    const channel: string = campaign.channel ?? "whatsapp";
    const useWhatsApp = channel === "whatsapp" || channel === "both";
    const useEmail = (channel === "email" || channel === "both") && emailReady(restaurant);

    // 3. Who receives it on each channel
    const customers = useWhatsApp ? await step.run("get-customers", async () => {
      const { data } = await supabaseAdmin.rpc("get_campaign_audience_v2", {
        p_restaurant_id: campaign.restaurant_id, p_segment: campaign.audience_segment, p_channel: "whatsapp",
        p_filter: campaign.custom_filter ?? null,
      });
      return (data ?? []) as Customer[];
    }) : [];
    const emailCustomers = useEmail ? await step.run("get-email-customers", async () => {
      const { data } = await supabaseAdmin.rpc("get_campaign_audience_v2", {
        p_restaurant_id: campaign.restaurant_id, p_segment: campaign.audience_segment, p_channel: "email",
        p_filter: campaign.custom_filter ?? null,
      });
      return (data ?? []) as Customer[];
    }) : [];

    if (customers.length === 0 && emailCustomers.length === 0) {
      await supabaseAdmin.from("campaigns").update({
        status: "completed",
        sent_count: 0,
        completed_at: new Date().toISOString(),
      }).eq("id", campaignId);
      return { sent: 0 };
    }

    // 4. Send in batches of 500 — each batch = ONE step
    const BATCH_SIZE = 500;
    let totalSent = 0;
    let totalFailed = 0;

    for (let i = 0; i < customers.length; i += BATCH_SIZE) {
      const batch = customers.slice(i, i + BATCH_SIZE);
      const batchIndex = Math.floor(i / BATCH_SIZE) + 1;

      const result = await step.run(`send-batch-${batchIndex}`, async () => {
        return sendBatch(batch, restaurant, campaign, campaignId);
      });

      totalSent += result.sent;
      totalFailed += result.failed;
    }

    if (emailCustomers.length > 0) {
      // Offer attached in the builder, shown in a highlighted box in the email
      const offerInfo = await step.run("get-email-offer", async () => {
        const { data: promo } = await supabaseAdmin.from("menu_promotions")
          .select("discount_type, discount_value, applicable_items, expires_at").eq("campaign_id", campaignId).eq("is_active", true).maybeSingle();
        if (!promo) return { line: null, endsAt: null };
        const cur = currencyFor(restaurant.country ?? "ZM");
        const amount = promo.discount_type === "percent" ? `${Number(promo.discount_value)}% off` : `${cur} ${Number(promo.discount_value)} off`;
        const scope = (promo.applicable_items ?? []).length ? "selected dishes" : "the whole menu";
        return {
          line: `${amount} ${scope}`,
          endsAt: promo.expires_at ? new Date(promo.expires_at).toLocaleDateString("en-GB", { day: "numeric", month: "long" }) : null,
        };
      });
      for (let i = 0; i < emailCustomers.length; i += BATCH_SIZE) {
        const batch = emailCustomers.slice(i, i + BATCH_SIZE);
        const result = await step.run(`send-email-batch-${Math.floor(i / BATCH_SIZE) + 1}`, async () =>
          sendEmailCampaignBatch(batch, restaurant, campaign, campaignId, offerInfo.line, offerInfo.endsAt));
        totalSent += result.sent;
        totalFailed += result.failed;
      }
    }

    // 5. Mark campaign completed
    await step.run("complete-campaign", async () => {
      // Count from the logs so retried steps are never double-counted or missed
      const [{ count: sentN }, { count: failedN }] = await Promise.all([
        supabaseAdmin.from("campaign_logs").select("id", { count: "exact", head: true }).eq("campaign_id", campaignId).neq("status", "failed"),
        supabaseAdmin.from("campaign_logs").select("id", { count: "exact", head: true }).eq("campaign_id", campaignId).eq("status", "failed"),
      ]);
      await supabaseAdmin.from("campaigns").update({
        status: "completed",
        sent_count: sentN ?? totalSent,
        failed_count: failedN ?? totalFailed,
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq("id", campaignId);
    });

    // 6. Notification + email
    await step.run("create-notification", async () => {
      await supabaseAdmin.from("notifications").insert({
        restaurant_id: campaign.restaurant_id,
        type: "campaign_completed",
        title: "Campaign Sent ✓",
        body: `${campaign.name} was sent to ${totalSent} customers${totalFailed > 0 ? ` (${totalFailed} failed)` : ""}.`,
        is_read: false,
      });

      const prefs = (restaurant.notification_preferences ?? {}) as Record<string, boolean>;
      if (prefs.notify_via_email !== false && prefs.campaign_completed !== false) {
        const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL ?? "https://elevate-crm-gamma.vercel.app";
        const { count: deliveredCount } = await supabaseAdmin
          .from("campaign_logs")
          .select("*", { count: "exact", head: true })
          .eq("campaign_id", campaignId)
          .eq("status", "delivered");

        await sendEmail(
          restaurant.email,
          `✓ Campaign sent — "${campaign.name}" reached ${totalSent} customers`,
          campaignCompletedEmail({
            restaurantName: restaurant.name,
            campaignName: campaign.name,
            audienceSegment: campaign.audience_segment,
            sentCount: totalSent,
            deliveredCount: deliveredCount ?? 0,
            completedAt: new Date().toLocaleString("en-GB", { timeZone: "Africa/Lusaka" }),
            dashboardUrl: `${BASE_URL}/campaigns`,
            settingsUrl: `${BASE_URL}/settings`,
          })
        );
      }
    });

    // 7. Fire event for promo extraction
    await step.sendEvent("trigger-promo-extraction", {
      name: "campaign/completed",
      data: {
        campaignId,
        campaignName: campaign.name,
        campaignType: campaign.campaign_type,
        restaurantId: campaign.restaurant_id,
        messageBody: campaign.message_body,
        audienceSegment: campaign.audience_segment,
      },
    });

    return { sent: totalSent, failed: totalFailed, campaignId };
  }
);

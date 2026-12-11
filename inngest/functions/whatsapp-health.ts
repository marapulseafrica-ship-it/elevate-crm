import { createClient } from "@supabase/supabase-js";
import { inngest } from "../client";
import { sendEmail } from "@/lib/email";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const AGENCY_EMAIL = process.env.NEXT_PUBLIC_SUPER_ADMIN_EMAIL ?? "danielkimara7@gmail.com";

/**
 * Every morning: check each restaurant's WhatsApp connection still works
 * (token not expired, number reachable) so campaigns don't silently fail.
 * Warns the restaurant in-app and the agency by email, at most once a day.
 */
export const whatsappHealth = inngest.createFunction(
  { id: "whatsapp-health", triggers: [{ cron: "TZ=Africa/Lusaka 30 7 * * *" }, { event: "whatsapp/health-check" }] },
  async ({ step }: { step: any }) => {
    const restaurants = await step.run("get-connected", async () => {
      const { data } = await supabaseAdmin
        .from("restaurants")
        .select("id, name, whatsapp_phone_number_id, whatsapp_access_token")
        .eq("is_active", true)
        .not("whatsapp_phone_number_id", "is", null)
        .not("whatsapp_access_token", "is", null);
      return data ?? [];
    });

    const problems: { name: string; reason: string }[] = [];

    for (const r of restaurants as any[]) {
      const result = await step.run(`check-${r.id}`, async () => {
        try {
          const res = await fetch(
            `https://graph.facebook.com/v18.0/${r.whatsapp_phone_number_id}?fields=display_phone_number,quality_rating,code_verification_status`,
            { headers: { Authorization: `Bearer ${r.whatsapp_access_token}` } }
          );
          const body = await res.json().catch(() => ({}));
          if (res.ok) {
            const q = body?.quality_rating;
            return q === "RED" ? { ok: false, reason: "Meta has rated this number's quality RED — messages may be limited." } : { ok: true };
          }
          const code = body?.error?.code;
          const msg: string = body?.error?.message ?? `HTTP ${res.status}`;
          if (code === 190 || /expired|session|access token/i.test(msg))
            return { ok: false, reason: "The WhatsApp access token has expired or been revoked. Campaigns cannot send until a new permanent token is saved." };
          return { ok: false, reason: `WhatsApp connection error: ${msg.slice(0, 160)}` };
        } catch {
          return { ok: true }; // network blip — try again tomorrow rather than raise a false alarm
        }
      });

      if (!result.ok) {
        problems.push({ name: r.name, reason: result.reason });
        await step.run(`notify-${r.id}`, async () => {
          const since = new Date(Date.now() - 20 * 3600 * 1000).toISOString();
          const { count } = await supabaseAdmin.from("notifications").select("id", { count: "exact", head: true })
            .eq("restaurant_id", r.id).eq("type", "whatsapp_health").gte("created_at", since);
          if ((count ?? 0) > 0) return;
          await supabaseAdmin.from("notifications").insert({
            restaurant_id: r.id,
            type: "whatsapp_health",
            title: "⚠️ WhatsApp needs attention",
            body: `${result.reason} Go to Settings → WhatsApp, or contact Elevate for help.`,
            is_read: false,
          });
        });
      }
    }

    if (problems.length) {
      await step.run("email-agency", async () => {
        const list = problems.map((p) => `<li><b>${p.name}</b>: ${p.reason}</li>`).join("");
        await sendEmail(AGENCY_EMAIL, `WhatsApp problems at ${problems.length} restaurant(s)`,
          `<p>This morning's WhatsApp check found:</p><ul>${list}</ul><p>Campaigns to these restaurants' customers will fail until fixed.</p>`);
      });
    }

    return { checked: restaurants.length, problems: problems.length };
  }
);

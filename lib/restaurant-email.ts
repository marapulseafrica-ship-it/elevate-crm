// Campaign emails are sent through each restaurant's OWN Resend account
// (their API key, their verified domain), so they pay for their own sending.

const RESEND = "https://api.resend.com";

export interface RestaurantEmailConfig {
  resend_api_key: string | null;
  email_from_name: string | null;
  email_from_address: string | null;
  email_reply_to?: string | null;
}

export function emailReady(r: Partial<RestaurantEmailConfig> | null | undefined) {
  return !!(r?.resend_api_key && r?.email_from_address);
}

export function fromHeader(r: RestaurantEmailConfig, restaurantName: string) {
  const name = (r.email_from_name || restaurantName).replace(/[<>"]/g, "");
  return `${name} <${r.email_from_address}>`;
}

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function campaignEmailHtml(opts: {
  restaurantName: string;
  logoUrl?: string | null;
  customerName: string;
  body: string;
  offerLine?: string | null;
  endsAt?: string | null;
  unsubscribeUrl: string;
}) {
  const paragraphs = esc(opts.body).split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px;line-height:1.6">${p.replace(/\n/g, "<br>")}</p>`).join("");
  const logo = opts.logoUrl
    ? `<img src="${esc(opts.logoUrl)}" alt="${esc(opts.restaurantName)}" width="56" height="56" style="border-radius:12px;display:block;margin:0 auto 10px;object-fit:cover">`
    : "";
  const offer = opts.offerLine
    ? `<div style="margin:18px 0;padding:16px;border-radius:12px;background:#f5f3ff;border:1px solid #ddd6fe;text-align:center">
         <div style="font-size:18px;font-weight:700;color:#5b21b6">${esc(opts.offerLine)}</div>
         <div style="font-size:13px;color:#6b7280;margin-top:4px">Check in with the QR code at ${esc(opts.restaurantName)} to see it on the menu${opts.endsAt ? ` · until ${esc(opts.endsAt)}` : ""}</div>
       </div>`
    : "";
  return `<!DOCTYPE html><html><body style="margin:0;background:#f4f4f5;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#111827">
  <div style="max-width:560px;margin:0 auto;padding:24px 16px">
    <div style="background:#fff;border-radius:16px;padding:28px 24px;border:1px solid #e5e7eb">
      <div style="text-align:center;margin-bottom:18px">${logo}<div style="font-weight:700;font-size:18px">${esc(opts.restaurantName)}</div></div>
      <p style="margin:0 0 14px;line-height:1.6">Hi ${esc(opts.customerName || "there")},</p>
      ${paragraphs}
      ${offer}
    </div>
    <p style="text-align:center;font-size:12px;color:#9ca3af;margin:16px 0 0;line-height:1.6">
      You're getting this because you're a guest of ${esc(opts.restaurantName)}.<br>
      <a href="${esc(opts.unsubscribeUrl)}" style="color:#9ca3af">Unsubscribe from emails</a>
    </p>
  </div></body></html>`;
}

export function campaignEmailText(opts: { restaurantName: string; customerName: string; body: string; offerLine?: string | null; unsubscribeUrl: string }) {
  return `Hi ${opts.customerName || "there"},\n\n${opts.body}\n\n${opts.offerLine ? opts.offerLine + "\n\n" : ""}— ${opts.restaurantName}\n\nUnsubscribe: ${opts.unsubscribeUrl}`;
}

// Sends up to 100 emails per request through the restaurant's Resend account
export async function sendBatch(apiKey: string, emails: any[]): Promise<{ ids: (string | null)[]; error: string | null }> {
  const res = await fetch(`${RESEND}/emails/batch`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(emails),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { ids: emails.map(() => null), error: data?.message ?? `Resend error ${res.status}` };
  const list = Array.isArray(data?.data) ? data.data : [];
  return { ids: emails.map((_, i) => list[i]?.id ?? null), error: null };
}

export async function sendOne(apiKey: string, email: any): Promise<{ id: string | null; error: string | null }> {
  const res = await fetch(`${RESEND}/emails`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(email),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { id: null, error: data?.message ?? `Resend error ${res.status}` };
  return { id: data?.id ?? null, error: null };
}

// Checks the key and that the sender's domain is verified in their Resend account
export async function checkResend(apiKey: string, fromAddress: string): Promise<{ ok: boolean; message: string; domainChecked: boolean }> {
  const domain = fromAddress.split("@")[1]?.toLowerCase();
  if (!domain) return { ok: false, message: "The sender address isn't a valid email.", domainChecked: false };
  const res = await fetch(`${RESEND}/domains`, { headers: { Authorization: `Bearer ${apiKey}` } });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 403) {
    // "Sending access" keys can't list domains — that's fine, a test email will prove it works
    if (String(data?.name ?? data?.message ?? "").toLowerCase().includes("restricted")) {
      return { ok: true, message: "Key saved (sending-only key). Send a test email to confirm your domain works.", domainChecked: false };
    }
    return { ok: false, message: "Resend rejected this API key. Copy it again from Resend → API Keys.", domainChecked: false };
  }
  if (!res.ok) return { ok: false, message: data?.message ?? "Couldn't reach Resend. Try again.", domainChecked: false };
  const domains: any[] = Array.isArray(data?.data) ? data.data : [];
  const match = domains.find((d) => String(d.name).toLowerCase() === domain || domain.endsWith("." + String(d.name).toLowerCase()));
  if (!match) return { ok: false, message: `${domain} isn't added in your Resend account. Add it under Resend → Domains first.`, domainChecked: true };
  if (match.status !== "verified") return { ok: false, message: `${match.name} is added but not verified yet (status: ${match.status}). Finish the DNS step in Resend → Domains.`, domainChecked: true };
  return { ok: true, message: `✓ Connected. ${match.name} is verified.`, domainChecked: true };
}

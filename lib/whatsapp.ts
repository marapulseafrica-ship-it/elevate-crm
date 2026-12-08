import { createHmac, randomInt, timingSafeEqual } from "crypto";

const GRAPH = "https://graph.facebook.com/v18.0";

export interface WaRestaurant {
  whatsapp_phone_number_id: string | null;
  whatsapp_access_token: string | null;
}

// Restaurant's WhatsApp Business display number (digits only), cached for a day.
export async function getBusinessNumber(r: WaRestaurant): Promise<string | null> {
  if (!r.whatsapp_phone_number_id || !r.whatsapp_access_token) return null;
  try {
    const res = await fetch(`${GRAPH}/${r.whatsapp_phone_number_id}?fields=display_phone_number`, {
      headers: { Authorization: `Bearer ${r.whatsapp_access_token}` },
      next: { revalidate: 86400 },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const digits = String(data?.display_phone_number ?? "").replace(/\D/g, "");
    return digits || null;
  } catch {
    return null;
  }
}

// Free-form reply. Allowed within 24h after the customer messaged the business.
export async function sendWhatsAppText(r: WaRestaurant, toDigits: string, body: string): Promise<void> {
  if (!r.whatsapp_phone_number_id || !r.whatsapp_access_token) return;
  await fetch(`${GRAPH}/${r.whatsapp_phone_number_id}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${r.whatsapp_access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: toDigits, type: "text", text: { body } }),
  }).catch(() => {});
}

// Meta signs every webhook with the app's App Secret (X-Hub-Signature-256: sha256=<hex>)
export function validMetaSignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function makeOptinCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
  let s = "";
  for (let i = 0; i < 6; i++) s += alphabet[randomInt(alphabet.length)];
  return s;
}

import { createHmac, timingSafeEqual } from "crypto";

// Signed unsubscribe links for campaign emails (no login needed)
function secret() {
  return process.env.CHECKIN_PASS_SECRET ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
}
function sig(customerId: string) {
  return createHmac("sha256", secret()).update(`unsub:${customerId}`).digest("base64url").slice(0, 32);
}

export function unsubscribeUrl(customerId: string) {
  const base = process.env.NEXT_PUBLIC_BASE_URL ?? "https://elevate-crm-gamma.vercel.app";
  return `${base}/api/email/unsubscribe?c=${customerId}&t=${sig(customerId)}`;
}

export function validUnsubscribe(customerId: string | null, token: string | null) {
  if (!customerId || !token) return false;
  const a = Buffer.from(token), b = Buffer.from(sig(customerId));
  return a.length === b.length && timingSafeEqual(a, b);
}

import { createHmac, timingSafeEqual } from "crypto";

// A signed "check-in pass" proves a customer checked in at a restaurant recently.
// The menu, ordering and ratings trust only this pass, never names, phones or
// customer groups sent from the browser.

const PASS_HOURS = 4;

function secret(): string {
  return process.env.CHECKIN_PASS_SECRET ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
}

function b64url(buf: Buffer | string): string {
  return Buffer.from(buf).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

export interface CheckinPass { c: string; r: string; exp: number }

export function signCheckinPass(customerId: string, restaurantId: string): { token: string; expiresAt: number } {
  const exp = Date.now() + PASS_HOURS * 60 * 60 * 1000;
  const payload = b64url(JSON.stringify({ c: customerId, r: restaurantId, exp } satisfies CheckinPass));
  const sig = b64url(createHmac("sha256", secret()).update(payload).digest());
  return { token: `${payload}.${sig}`, expiresAt: exp };
}

export function verifyCheckinPass(token: string | null | undefined, restaurantId?: string): CheckinPass | null {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expected = b64url(createHmac("sha256", secret()).update(payload).digest());
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString()) as CheckinPass;
    if (!data.c || !data.r || data.exp < Date.now()) return null;
    if (restaurantId && data.r !== restaurantId) return null;
    return data;
  } catch {
    return null;
  }
}

// Date as YYYY-MM-DD in the restaurant's timezone
export function localDate(d: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function clientIp(headers: Headers): string {
  return (headers.get("x-forwarded-for")?.split(",")[0] ?? headers.get("x-real-ip") ?? "unknown").trim();
}

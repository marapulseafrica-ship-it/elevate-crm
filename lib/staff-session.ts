// Staff portal sessions. Staff don't have Supabase accounts: they log in at /s/<restaurant>
// with phone + 4-digit PIN, and get a signed, HttpOnly cookie. Every request re-checks the
// staff member is still active and that their PIN hasn't been reset (session_version).
import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import type { PaymentMethod } from "@/types/database";

export const STAFF_COOKIE = "elevate_staff";
const SESSION_HOURS = 14; // one long shift

export const PAYMENT_METHODS: { id: PaymentMethod; label: string }[] = [
  { id: "cash", label: "Cash" },
  { id: "mtn", label: "MTN MoMo" },
  { id: "airtel", label: "Airtel Money" },
  { id: "card", label: "Card" },
  { id: "other", label: "Other" },
];

export const staffDb = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

function secret(): string {
  // Domain-separated from the check-in pass, so one can never be used as the other
  return "staff-session:" + (process.env.CHECKIN_PASS_SECRET ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "");
}
const b64url = (buf: Buffer | string) =>
  Buffer.from(buf).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

interface Token { s: string; r: string; v: number; exp: number }

export function signStaffSession(staffId: string, restaurantId: string, version: number) {
  const exp = Date.now() + SESSION_HOURS * 3600 * 1000;
  const payload = b64url(JSON.stringify({ s: staffId, r: restaurantId, v: version, exp } satisfies Token));
  const sig = b64url(createHmac("sha256", secret()).update(payload).digest());
  return { token: `${payload}.${sig}`, maxAge: SESSION_HOURS * 3600 };
}

function verify(token: string | undefined): Token | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expected = b64url(createHmac("sha256", secret()).update(payload).digest());
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const t = JSON.parse(Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString()) as Token;
    return t.exp > Date.now() && t.s && t.r ? t : null;
  } catch { return null; }
}

export interface StaffSession {
  staff: { id: string; name: string; role: "staff" | "manager"; mustChangePin: boolean };
  restaurant: { id: string; name: string; slug: string; country: string | null; timezone: string | null; logo_url: string | null };
}

/** The signed-in staff member, or null. Pass slug to require it to be this restaurant. */
export async function getStaffSession(slug?: string): Promise<StaffSession | null> {
  const t = verify(cookies().get(STAFF_COOKIE)?.value);
  if (!t) return null;
  const db = staffDb();
  const { data: s } = await db.from("restaurant_staff")
    .select("id, name, role, is_active, session_version, must_change_pin, restaurant_id, restaurants(id, name, slug, country, timezone, logo_url, is_active)")
    .eq("id", t.s).maybeSingle();
  const r: any = (s as any)?.restaurants;
  if (!s || !s.is_active || s.session_version !== t.v || s.restaurant_id !== t.r || !r?.is_active) return null;
  if (slug && r.slug !== slug) return null;
  return {
    staff: { id: s.id, name: s.name, role: s.role as "staff" | "manager", mustChangePin: !!(s as any).must_change_pin },
    restaurant: { id: r.id, name: r.name, slug: r.slug, country: r.country, timezone: r.timezone, logo_url: r.logo_url },
  };
}

export function restaurantTz(r: { country?: string | null; timezone?: string | null }) {
  return r.timezone || (r.country === "UG" ? "Africa/Kampala" : "Africa/Lusaka");
}

/** Today's date (YYYY-MM-DD) in the restaurant's time zone — used for "sold out today". */
export function todayIn(tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** For portal actions: signed in AND has chosen their own PIN. */
export async function requireStaff(): Promise<{ session: StaffSession } | { error: string; status: number }> {
  const session = await getStaffSession();
  if (!session) return { error: "Please sign in.", status: 401 };
  if (session.staff.mustChangePin) return { error: "Choose your own PIN first.", status: 403 };
  return { session };
}

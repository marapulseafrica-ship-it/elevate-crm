import { NextRequest, NextResponse } from "next/server";
import { staffDb, signStaffSession, STAFF_COOKIE } from "@/lib/staff-session";
import { normalisePhone } from "@/lib/phone";
import { clientIp } from "@/lib/checkin-pass";

export async function POST(req: NextRequest) {
  const { slug, phone, pin } = await req.json().catch(() => ({}));
  if (!slug || !phone || !/^\d{4}$/.test(String(pin ?? ""))) {
    return NextResponse.json({ error: "Enter your phone number and 4-digit PIN." }, { status: 400 });
  }
  const db = staffDb();
  const { data: restaurant } = await db.from("restaurants").select("id, country, is_active").eq("slug", slug).maybeSingle();
  if (!restaurant?.is_active) return NextResponse.json({ error: "Restaurant not found." }, { status: 404 });

  const { data, error } = await db.rpc("staff_login", {
    p_restaurant_id: restaurant.id,
    p_phone: normalisePhone(String(phone).trim(), restaurant.country),
    p_pin: String(pin),
    p_ip: clientIp(req.headers),
  });
  if (error || !data) return NextResponse.json({ error: "Could not sign in. Please try again." }, { status: 500 });
  if (!data.ok) {
    const msg =
      data.error === "locked" ? `Too many wrong PINs. Try again in ${data.minutes} minute${data.minutes === 1 ? "" : "s"}, or ask the owner to reset your PIN.` :
      data.error === "too_many" ? "Too many failed attempts from this network. Please wait 15 minutes." :
      "Wrong phone number or PIN.";
    return NextResponse.json({ error: msg }, { status: 401 });
  }

  const { token, maxAge } = signStaffSession(data.staff_id, restaurant.id, data.version);
  const res = NextResponse.json({ ok: true, name: data.name, role: data.role });
  res.cookies.set(STAFF_COOKIE, token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge });
  return res;
}

import { NextRequest, NextResponse } from "next/server";
import { getCurrentRestaurant } from "@/lib/queries/restaurant";
import { staffDb } from "@/lib/staff-session";
import { normalisePhone, isPlausiblePhone } from "@/lib/phone";

// Owner adds a staff member (name, phone, role, 4-digit PIN)
export async function POST(req: NextRequest) {
  const restaurant = await getCurrentRestaurant();
  if (!restaurant) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { name, phone, role, pin } = await req.json().catch(() => ({}));

  const cleanName = String(name ?? "").trim();
  const cleanPhone = normalisePhone(String(phone ?? "").trim(), (restaurant as any).country);
  if (cleanName.length < 2) return NextResponse.json({ error: "Enter the staff member's name." }, { status: 400 });
  if (!isPlausiblePhone(cleanPhone)) return NextResponse.json({ error: "Enter a valid phone number." }, { status: 400 });
  if (!/^\d{4}$/.test(String(pin ?? ""))) return NextResponse.json({ error: "PIN must be 4 digits." }, { status: 400 });
  if (!["staff", "manager"].includes(role)) return NextResponse.json({ error: "Choose Staff or Manager." }, { status: 400 });

  const db = staffDb();
  const { data: row, error } = await db.from("restaurant_staff")
    .insert({ restaurant_id: restaurant.id, name: cleanName, phone: cleanPhone, role })
    .select("id").single();
  if (error) {
    if (error.message.includes("STAFF_LIMIT_REACHED")) {
      const lim = error.message.split("STAFF_LIMIT_REACHED:")[1]?.match(/\d+/)?.[0];
      return NextResponse.json({ error: `Your plan allows ${lim} staff. Remove someone or upgrade in Billing.` }, { status: 403 });
    }
    if (error.code === "23505") return NextResponse.json({ error: "Someone with this phone number is already on your staff." }, { status: 409 });
    return NextResponse.json({ error: "Could not add staff member." }, { status: 500 });
  }
  const { error: pinErr } = await db.rpc("staff_set_pin", { p_staff_id: row.id, p_pin: String(pin) });
  if (pinErr) {
    await db.from("restaurant_staff").delete().eq("id", row.id);
    return NextResponse.json({ error: "Could not set the PIN." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

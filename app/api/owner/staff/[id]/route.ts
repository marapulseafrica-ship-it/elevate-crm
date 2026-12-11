import { NextRequest, NextResponse } from "next/server";
import { getCurrentRestaurant } from "@/lib/queries/restaurant";
import { staffDb } from "@/lib/staff-session";

async function ownStaff(id: string) {
  const restaurant = await getCurrentRestaurant();
  if (!restaurant) return null;
  const { data } = await staffDb().from("restaurant_staff").select("id, session_version")
    .eq("id", id).eq("restaurant_id", restaurant.id).maybeSingle();
  return data;
}

// Change role, reset PIN, or switch access on/off. Any change to PIN or access signs them out.
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const s = await ownStaff(params.id);
  if (!s) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const { role, pin, active } = await req.json().catch(() => ({}));
  const db = staffDb();

  if (pin !== undefined) {
    if (!/^\d{4}$/.test(String(pin))) return NextResponse.json({ error: "PIN must be 4 digits." }, { status: 400 });
    const { error } = await db.rpc("staff_set_pin", { p_staff_id: s.id, p_pin: String(pin) });
    if (error) return NextResponse.json({ error: "Could not reset the PIN." }, { status: 500 });
  }
  const update: Record<string, any> = {};
  if (role !== undefined) {
    if (!["staff", "manager"].includes(role)) return NextResponse.json({ error: "Choose Staff or Manager." }, { status: 400 });
    update.role = role;
  }
  if (active !== undefined) {
    update.is_active = !!active;
    if (!active) update.session_version = s.session_version + 1;
  }
  if (Object.keys(update).length) {
    const { error } = await db.from("restaurant_staff").update(update).eq("id", s.id);
    if (error?.message.includes("STAFF_LIMIT_REACHED")) {
      return NextResponse.json({ error: "Your plan's staff limit is reached. Remove someone or upgrade in Billing." }, { status: 403 });
    }
    if (error) return NextResponse.json({ error: "Could not update." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const s = await ownStaff(params.id);
  if (!s) return NextResponse.json({ error: "Not found." }, { status: 404 });
  // Order history keeps their name; only the login is removed
  const { error } = await staffDb().from("restaurant_staff").delete().eq("id", s.id);
  if (error) return NextResponse.json({ error: "Could not remove." }, { status: 500 });
  return NextResponse.json({ ok: true });
}

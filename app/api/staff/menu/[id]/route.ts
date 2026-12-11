import { NextRequest, NextResponse } from "next/server";
import { requireStaff, staffDb, restaurantTz, todayIn } from "@/lib/staff-session";

// Any staff: mark a dish sold out for today (or back in stock).
// Managers also: change name, price, or switch the dish on/off the menu.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireStaff();
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { session } = auth;
  const body = await req.json().catch(() => ({}));
  const update: Record<string, any> = {};

  if (typeof body.soldOutToday === "boolean") {
    update.sold_out_on = body.soldOutToday ? todayIn(restaurantTz(session.restaurant)) : null;
  }
  const managerFields = ["name", "price", "available"].filter((k) => k in body);
  if (managerFields.length) {
    if (session.staff.role !== "manager") return NextResponse.json({ error: "Only managers can edit dishes." }, { status: 403 });
    if ("name" in body) {
      const name = String(body.name ?? "").trim();
      if (name.length < 2 || name.length > 80) return NextResponse.json({ error: "Dish name must be 2–80 characters." }, { status: 400 });
      update.name = name;
    }
    if ("price" in body) {
      const price = Number(body.price);
      if (!(price >= 0 && price < 1_000_000)) return NextResponse.json({ error: "Enter a valid price." }, { status: 400 });
      update.price = Math.round(price * 100) / 100;
    }
    if ("available" in body) update.is_available = !!body.available;
  }
  if (!Object.keys(update).length) return NextResponse.json({ error: "Nothing to change." }, { status: 400 });

  const { data, error } = await staffDb().from("menu_items").update(update)
    .eq("id", params.id).eq("restaurant_id", session.restaurant.id).select("id");
  if (error || !data?.length) return NextResponse.json({ error: "Could not update the dish." }, { status: 400 });
  return NextResponse.json({ ok: true });
}

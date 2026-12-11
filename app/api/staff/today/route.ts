import { NextResponse } from "next/server";
import { getStaffSession, staffDb } from "@/lib/staff-session";

export const dynamic = "force-dynamic";

// Managers only: today's cash-up
export async function GET() {
  const session = await getStaffSession();
  if (!session) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  if (session.staff.role !== "manager") return NextResponse.json({ error: "Managers only." }, { status: 403 });
  const { data, error } = await staffDb().rpc("orders_day_summary", { p_restaurant_id: session.restaurant.id });
  if (error) return NextResponse.json({ error: "Could not load today's summary." }, { status: 500 });
  return NextResponse.json(data);
}

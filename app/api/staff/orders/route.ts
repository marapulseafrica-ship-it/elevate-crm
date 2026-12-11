import { NextResponse } from "next/server";
import { requireStaff, staffDb } from "@/lib/staff-session";

export const dynamic = "force-dynamic";

// Open orders plus today's finished ones. Staff see first names only — never phone numbers.
export async function GET() {
  const auth = await requireStaff();
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { session } = auth;
  const db = staffDb();
  const since = new Date(Date.now() - 18 * 3600 * 1000).toISOString();

  const { data: orders, error } = await db.from("orders")
    .select("id, customer_name, table_number, status, total_amount, notes, created_at, payment_method, paid_at, cancel_reason, promotion_id, served_by_staff_id, server:restaurant_staff!orders_served_by_staff_id_fkey(name), items:order_items(item_name, quantity, item_price, subtotal), menu_promotions!orders_promotion_id_fkey(title), order_events(actor, action, note, created_at)")
    .eq("restaurant_id", session.restaurant.id)
    .or(`status.in.(pending,confirmed),created_at.gte."${since}"`)
    .order("created_at", { ascending: false })
    .limit(150);
  if (error) {
    console.error("[staff/orders]", error.message);
    return NextResponse.json({ error: "Could not load orders." }, { status: 500 });
  }

  const ids = (orders ?? []).map((o: any) => o.id);
  const { data: rewards } = ids.length
    ? await db.from("customer_referrals").select("friend_reward_order_id, referrer_reward_order_id")
        .or(`friend_reward_order_id.in.(${ids.join(",")}),referrer_reward_order_id.in.(${ids.join(",")})`)
    : { data: [] as any[] };
  const rewardOrders = new Map<string, string>();
  for (const r of rewards ?? []) {
    if (r.friend_reward_order_id) rewardOrders.set(r.friend_reward_order_id, "Referral welcome gift");
    if (r.referrer_reward_order_id) rewardOrders.set(r.referrer_reward_order_id, "Referral thank-you reward");
  }

  // Managers can hand a table to someone else
  const { data: team } = session.staff.role === "manager"
    ? await db.from("restaurant_staff").select("id, name").eq("restaurant_id", session.restaurant.id).eq("is_active", true).order("name")
    : { data: [] as any[] };

  return NextResponse.json({
    me: session.staff.id,
    isManager: session.staff.role === "manager",
    team: team ?? [],
    orders: (orders ?? []).map((o: any) => ({
      id: o.id,
      customer: String(o.customer_name ?? "Guest").split(" ")[0],
      table: o.table_number,
      status: o.status,
      total: Number(o.total_amount),
      notes: o.notes,
      created_at: o.created_at,
      payment_method: o.payment_method,
      cancel_reason: o.cancel_reason,
      servedById: o.served_by_staff_id,
      servedBy: o.server?.name ?? null,
      offer: rewardOrders.get(o.id) ?? o.menu_promotions?.title ?? null,
      items: (o.items ?? []).map((i: any) => ({ name: i.item_name, qty: i.quantity, subtotal: Number(i.subtotal) })),
      history: (o.order_events ?? []).sort((a: any, b: any) => a.created_at.localeCompare(b.created_at)),
    })),
  });
}

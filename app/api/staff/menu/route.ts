import { NextResponse } from "next/server";
import { requireStaff, staffDb, restaurantTz, todayIn } from "@/lib/staff-session";
import { getLiveCombos } from "@/lib/combos";
import { restaurantClock, promoUsableNow } from "@/lib/promo-rules";

export const dynamic = "force-dynamic";

// Menu (with today's sold-out state) and the offers customers can see right now
export async function GET() {
  const auth = await requireStaff();
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { session } = auth;
  const db = staffDb();
  const rid = session.restaurant.id;
  const tz = restaurantTz(session.restaurant);
  const today = todayIn(tz);

  const [{ data: items }, { data: promos }, combos] = await Promise.all([
    db.from("menu_items").select("id, name, price, description, is_available, sold_out_on, menu_categories(name, sort_order)")
      .eq("restaurant_id", rid).order("sort_order"),
    db.from("menu_promotions").select("id, title, discount_type, discount_value, eligible_segment, campaign_id, kind, days_of_week, start_time, end_time, starts_at, expires_at, one_per_customer, applicable_items")
      .eq("restaurant_id", rid).eq("is_active", true),
    getLiveCombos(db, rid, tz),
  ]);

  // Offers live right now, described for staff (group/campaign offers apply only to some customers)
  const nowIso = new Date().toISOString();
  const clock = restaurantClock(tz);
  const live = (promos ?? []).filter((p: any) => promoUsableNow({ ...p, campaign_id: null, eligible_segment: null }, {
    nowIso, clock, segment: "any", receivedCampaigns: new Set(), usedPromoIds: new Set(),
  }));

  return NextResponse.json({
    today,
    items: (items ?? []).map((i: any) => ({
      id: i.id, name: i.name, price: Number(i.price), description: i.description,
      category: i.menu_categories?.name ?? "Other", categoryOrder: i.menu_categories?.sort_order ?? 999,
      available: i.is_available, soldOutToday: i.sold_out_on === today,
    })),
    offers: live.map((p: any) => ({
      id: p.id, title: p.title,
      amount: p.discount_type === "percent" ? `${Number(p.discount_value)}% off` : `${Number(p.discount_value)} off`,
      who: p.campaign_id ? "Only customers who got the campaign message" :
           p.eligible_segment && p.eligible_segment !== "all" ? `Only ${p.eligible_segment} customers` : "Everyone",
      kind: p.kind ?? "standard",
      when: p.kind === "happy_hour" && p.start_time ? `${String(p.start_time).slice(0, 5)}–${String(p.end_time).slice(0, 5)}` : null,
      until: p.expires_at,
      dishes: (p.applicable_items ?? []).length ? (p.applicable_items as string[]).map((id) => (items ?? []).find((i: any) => i.id === id)?.name).filter(Boolean) : null,
      onePerCustomer: !!p.one_per_customer,
    })),
    combos: combos.map((c) => ({ id: c.id, name: c.name, price: c.price, normalPrice: c.normalPrice, items: c.items.map((i) => `${i.quantity}× ${i.name}`), time: c.timeLabel })),
  });
}

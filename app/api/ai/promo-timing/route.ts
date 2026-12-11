import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentRestaurant } from "@/lib/queries/restaurant";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MIN_EVENTS = 30;

type Cell = { d: number; h: number; n: number };
const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;

// Best time to send a campaign, from this restaurant's own check-ins, orders and message reads.
// Rule: send 1–3 hours BEFORE the busiest time (when people decide where to eat),
// at the hour customers most often read messages if we have enough read data.
export async function POST(_req: NextRequest) {
  try {
    const restaurant = await getCurrentRestaurant();
    if (!restaurant) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { data, error } = await createClient().rpc("get_campaign_timing_data", { p_restaurant_id: restaurant.id });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const t = (data ?? {}) as { tz: string; checkins: number; orders: number; busy: Cell[]; reads: Cell[] };
    const busy = (t.busy ?? []).map((c) => ({ d: +c.d, h: +c.h, n: +c.n }));
    const reads = (t.reads ?? []).map((c) => ({ d: +c.d, h: +c.h, n: +c.n }));
    const events = busy.reduce((s, c) => s + c.n, 0);
    const readTotal = reads.reduce((s, c) => s + c.n, 0);
    const tzLabel = t.tz === "Africa/Kampala" ? "Kampala time" : "Lusaka time";

    const dayTotals = DAYS.map((_, d) => busy.filter((c) => c.d === d).reduce((s, c) => s + c.n, 0));

    if (events < MIN_EVENTS) {
      return NextResponse.json({
        ready: false, dayTotals,
        basis: { checkins: t.checkins, orders: t.orders, reads: readTotal },
        message: `Not enough data yet — ${events} of ${MIN_EVENTS} check-ins/orders needed. Until then, a good default is to send around 10:00–11:00 for lunch or 15:00–16:00 for dinner, a day before your busiest day.`,
      });
    }

    const readsByHour = Array.from({ length: 24 }, (_, h) => reads.filter((c) => c.h === h).reduce((s, c) => s + c.n, 0));
    const useReads = readTotal >= 20;

    const planFor = (d: number) => {
      const cells = busy.filter((c) => c.d === d).sort((a, b) => b.n - a.n || a.h - b.h);
      const peak = cells[0]?.h ?? 13;
      const candidates = [peak - 3, peak - 2, peak - 1].filter((h) => h >= 8 && h <= 20);
      let send = candidates.length ? candidates[1] ?? candidates[0] : Math.max(8, Math.min(20, peak - 2));
      if (useReads && candidates.length) send = candidates.reduce((best, h) => (readsByHour[h] > readsByHour[best] ? h : best), send);
      return { day: DAYS[d], dayIndex: d, peakHour: peak, sendHour: send };
    };

    const order = dayTotals.map((n, d) => ({ d, n })).sort((a, b) => b.n - a.n).filter((x) => x.n > 0);
    const best = planFor(order[0].d);
    const second = order[1] ? planFor(order[1].d) : null;
    const confidence = events < 60 ? "low" : events < 200 ? "medium" : "high";
    const topReadHour = useReads ? readsByHour.indexOf(Math.max(...readsByHour)) : null;

    const message =
      `Send on ${best.day} at ${hh(best.sendHour)} (${tzLabel}). ${best.day} is your busiest day and it peaks around ${hh(best.peakHour)}, ` +
      `so the message lands while people are deciding where to eat.` +
      (second ? ` Second choice: ${second.day} at ${hh(second.sendHour)}.` : "") +
      (topReadHour != null ? ` Your customers read campaign messages most around ${hh(topReadHour)}.` : "");

    return NextResponse.json({
      ready: true, message, confidence, best, second, dayTotals, tz: t.tz,
      basis: { checkins: t.checkins, orders: t.orders, reads: readTotal },
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Internal error" }, { status: 500 });
  }
}

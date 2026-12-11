// Combo deals that are live right now for a restaurant (dates, days and lunch hours in the
// restaurant's own time zone). Used by the QR menu and re-checked by the order API.
import type { SupabaseClient } from "@supabase/supabase-js";

export interface LiveCombo {
  id: string; name: string; description: string | null; kind: string; serves: number | null;
  price: number; normalPrice: number; items: { name: string; quantity: number; image_url: string | null }[];
  until: string | null; timeLabel: string | null;
}

function localNow(tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday as string);
  return { dow, hhmm: `${p.hour}:${p.minute}` };
}

export async function getLiveCombos(db: SupabaseClient, restaurantId: string, tz: string): Promise<LiveCombo[]> {
  const { data } = await db
    .from("menu_combos")
    .select("*, menu_combo_items(quantity, menu_items(name, price, is_available, sold_out_on, image_url))")
    .eq("restaurant_id", restaurantId)
    .eq("is_active", true);
  const now = new Date();
  const { dow, hhmm } = localNow(tz);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return (data ?? [])
    .filter((c: any) => {
      if (c.starts_at && new Date(c.starts_at) > now) return false;
      if (c.ends_at && new Date(c.ends_at) <= now) return false;
      if (c.days_of_week?.length && !c.days_of_week.includes(dow)) return false;
      if (c.start_time && hhmm < c.start_time.slice(0, 5)) return false;
      if (c.end_time && hhmm >= c.end_time.slice(0, 5)) return false;
      const lines = c.menu_combo_items ?? [];
      return lines.length > 0 && lines.every((l: any) => l.menu_items && l.menu_items.is_available && l.menu_items.sold_out_on !== today);
    })
    .map((c: any) => ({
      id: c.id, name: c.name, description: c.description, kind: c.kind, serves: c.serves, price: Number(c.price),
      normalPrice: (c.menu_combo_items ?? []).reduce((t: number, l: any) => t + Number(l.menu_items?.price ?? 0) * l.quantity, 0),
      items: (c.menu_combo_items ?? []).map((l: any) => ({ name: l.menu_items?.name ?? "", quantity: l.quantity, image_url: l.menu_items?.image_url ?? null })),
      until: c.ends_at,
      timeLabel: c.start_time && c.end_time ? `${c.start_time.slice(0, 5)}–${c.end_time.slice(0, 5)}` : null,
    }));
}

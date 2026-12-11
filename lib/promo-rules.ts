// One place that decides whether an offer is usable right now by a customer.
// Used by the QR menu (what to show) and the order API (what to charge) so they always agree.

export interface PromoLike {
  id: string;
  expires_at: string | null;
  starts_at?: string | null;
  eligible_segment?: string | null;
  campaign_id?: string | null;
  kind?: string | null;               // standard | happy_hour | flash_sale
  days_of_week?: number[] | null;     // happy hour days (0 = Sunday)
  start_time?: string | null;         // happy hour hours, restaurant time
  end_time?: string | null;
  one_per_customer?: boolean | null;  // flash sale: one discounted order per customer
}

export function restaurantClock(tz: string, at = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(at).map((x) => [x.type, x.value]));
  return { dow: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday as string), hhmm: `${p.hour}:${p.minute}` };
}

export function inHappyHour(p: PromoLike, clock: { dow: number; hhmm: string }) {
  if (p.days_of_week?.length && !p.days_of_week.includes(clock.dow)) return false;
  if (p.start_time && clock.hhmm < p.start_time.slice(0, 5)) return false;
  if (p.end_time && clock.hhmm >= p.end_time.slice(0, 5)) return false;
  return true;
}

export function promoUsableNow(
  p: PromoLike,
  ctx: { nowIso: string; clock: { dow: number; hhmm: string }; segment: string; receivedCampaigns: Set<string>; usedPromoIds: Set<string> }
) {
  if (p.expires_at && p.expires_at <= ctx.nowIso) return false;
  if (p.starts_at && p.starts_at > ctx.nowIso) return false;
  if (p.kind === "happy_hour" && !inHappyHour(p, ctx.clock)) return false;
  if (p.one_per_customer && ctx.usedPromoIds.has(p.id)) return false;
  if (p.campaign_id) return ctx.receivedCampaigns.has(p.campaign_id);
  return !p.eligible_segment || p.eligible_segment === "all" || p.eligible_segment === ctx.segment;
}

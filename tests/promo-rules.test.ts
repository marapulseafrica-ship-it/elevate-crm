import { describe, it, expect } from "vitest";
import { promoUsableNow, inHappyHour, restaurantClock } from "@/lib/promo-rules";

const base = { nowIso: "2026-12-11T12:00:00.000Z", clock: { dow: 5, hhmm: "15:30" }, segment: "loyal", receivedCampaigns: new Set<string>(), usedPromoIds: new Set<string>() };

describe("promo rules", () => {
  it("menu promo for everyone works", () => {
    expect(promoUsableNow({ id: "a", expires_at: null }, base)).toBe(true);
  });
  it("expired or not-yet-started promos are refused", () => {
    expect(promoUsableNow({ id: "a", expires_at: "2026-12-11T11:00:00.000Z" }, base)).toBe(false);
    expect(promoUsableNow({ id: "a", expires_at: null, starts_at: "2026-12-12T00:00:00.000Z" }, base)).toBe(false);
  });
  it("segment promos only for that segment", () => {
    expect(promoUsableNow({ id: "a", expires_at: null, eligible_segment: "loyal" }, base)).toBe(true);
    expect(promoUsableNow({ id: "a", expires_at: null, eligible_segment: "lost" }, base)).toBe(false);
  });
  it("campaign promos only for customers who received the campaign", () => {
    const p = { id: "a", expires_at: null, campaign_id: "c1" };
    expect(promoUsableNow(p, base)).toBe(false);
    expect(promoUsableNow(p, { ...base, receivedCampaigns: new Set(["c1"]) })).toBe(true);
  });
  it("happy hour respects days and hours", () => {
    const p = { id: "h", expires_at: null, kind: "happy_hour", days_of_week: [5], start_time: "15:00", end_time: "17:00" };
    expect(inHappyHour(p, { dow: 5, hhmm: "15:00" })).toBe(true);
    expect(inHappyHour(p, { dow: 5, hhmm: "17:00" })).toBe(false);
    expect(inHappyHour(p, { dow: 6, hhmm: "16:00" })).toBe(false);
    expect(inHappyHour(p, { dow: 5, hhmm: "14:59" })).toBe(false);
  });
  it("flash sale can be used once per customer", () => {
    const p = { id: "f", expires_at: null, kind: "flash_sale", one_per_customer: true };
    expect(promoUsableNow(p, base)).toBe(true);
    expect(promoUsableNow(p, { ...base, usedPromoIds: new Set(["f"]) })).toBe(false);
  });
  it("restaurant clock uses the restaurant's time zone", () => {
    const c = restaurantClock("Africa/Kampala", new Date("2026-12-11T12:00:00Z"));
    expect(c).toEqual({ dow: 5, hhmm: "15:00" });
  });
});

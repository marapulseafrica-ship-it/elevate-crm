import { describe, it, expect } from "vitest";
import { referralsOn, cleanCode, referralLink, rewardAsPromo } from "@/lib/referrals";

describe("referrals", () => {
  it("only Pro and Premium restaurants with referrals switched on", () => {
    expect(referralsOn({ subscription_tier: "basic" })).toBe(false);
    expect(referralsOn({ subscription_tier: "pro" })).toBe(true);
    expect(referralsOn({ subscription_tier: "premium", referral_enabled: false })).toBe(false);
    expect(referralsOn(null)).toBe(false);
  });
  it("accepts only clean invite codes", () => {
    expect(cleanCode(" ha56u6 ")).toBe("HA56U6");
    expect(cleanCode("x'; drop")).toBeNull();
    expect(cleanCode("")).toBeNull();
  });
  it("builds the invite link and menu offer", () => {
    expect(referralLink("pizza-palace", "HA56U6")).toMatch(/\/c\/pizza-palace\?ref=HA56U6$/);
    const p = rewardAsPromo({ referralId: "r1", kind: "friend", percent: 15, items: [] }, "rest");
    expect(p.discount_value).toBe(15);
    expect(p.applicable_items).toEqual([]);
    expect(p.eligible_segment).toBe("all");
    const scoped = rewardAsPromo({ referralId: "r2", kind: "referrer", percent: 20, items: ["pizza1"] }, "rest", "Margherita");
    expect(scoped.applicable_items).toEqual(["pizza1"]);
    expect(scoped.title).toContain("20% off Margherita");
  });
});

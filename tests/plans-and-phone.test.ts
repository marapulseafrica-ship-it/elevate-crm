import { describe, it, expect } from "vitest";
import { PLANS, comboLimitFor, canAccess, normaliseTier, setupFeeUsd } from "@/lib/plans";
import { audienceAllowed, typeAllowed } from "@/lib/campaign-options";
import { normalisePhone, isPlausiblePhone } from "@/lib/phone";

describe("plans", () => {
  it("limits match the price list", () => {
    expect(PLANS.basic.customers).toBe(250);
    expect(PLANS.pro.customers).toBe(500);
    expect(PLANS.premium.customers).toBe(1000);
    expect([PLANS.basic.campaigns, PLANS.pro.campaigns, PLANS.premium.campaigns]).toEqual([2, 4, 6]);
    expect([comboLimitFor("basic"), comboLimitFor("pro"), comboLimitFor("premium")]).toEqual([2, 10, null]);
    expect(setupFeeUsd("UG")).toBe(25);
    expect(setupFeeUsd("ZM")).toBe(50);
  });
  it("unknown or old tiers fall back to basic", () => {
    expect(normaliseTier("starter")).toBe("basic");
    expect(normaliseTier(undefined)).toBe("basic");
  });
  it("campaign audiences and types are gated by plan", () => {
    expect(audienceAllowed("basic", "all")).toBe(true);
    expect(audienceAllowed("basic", "loyal")).toBe(false);
    expect(audienceAllowed("pro", "loyal")).toBe(true);
    expect(audienceAllowed("pro", "custom")).toBe(false);
    expect(typeAllowed("basic", "flash_sale")).toBe(false);
    expect(typeAllowed("premium", "flash_sale")).toBe(true);
    expect(canAccess("basic", "seasonal_promos")).toBe(false);
    expect(canAccess("pro", "seasonal_promos")).toBe(true);
  });
});

describe("phone numbers", () => {
  it("turns local formats into international ones", () => {
    expect(normalisePhone("0772 123 456", "UG")).toBe("+256772123456");
    expect(normalisePhone("772123456", "UG")).toBe("+256772123456");
    expect(normalisePhone("0977-123-456", "ZM")).toBe("+260977123456");
    expect(normalisePhone("+260977123456", "UG")).toBe("+260977123456");
    expect(normalisePhone("260977123456", "UG")).toBe("+260977123456");
    expect(normalisePhone("00256772123456", "ZM")).toBe("+256772123456");
    expect(isPlausiblePhone("+256772123456")).toBe(true);
    expect(isPlausiblePhone("+1234")).toBe(false);
  });
});

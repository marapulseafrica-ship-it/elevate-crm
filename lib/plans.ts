export type PlanTier = "basic" | "pro" | "premium";

export interface PlanLimits {
  customers: number;       // max customers (Infinity = unlimited)
  campaigns: number;       // max campaigns per month (Infinity = unlimited)
  menuItems: number;       // max dishes on the menu (Infinity = unlimited)
}

export interface PlanConfig extends PlanLimits {
  name: string;
  label: string;
  price: string;
  priceNote: string;
  color: string;
  features: string[];
  notIncluded: string[];
}

export const TRIAL_MONTHS = 1;

// Optional one-time service: ElevateAI connects the restaurant's WhatsApp + Resend for them
export const SETUP_FEE_USD: Record<string, number> = { UG: 25, ZM: 50 };
export function setupFeeUsd(country?: string | null) {
  return SETUP_FEE_USD[(country ?? "ZM").toUpperCase()] ?? 50;
}

export const PLANS: Record<PlanTier, PlanConfig> = {
  basic: {
    name: "basic",
    label: "Basic",
    price: "$20",
    priceNote: "per month",
    color: "emerald",
    customers: 1000,
    campaigns: 5,
    menuItems: 40,
    features: [
      "1 month free",
      "Up to 1,000 customers",
      "5 campaigns per month",
      "QR check-in & WhatsApp opt-in",
      "QR menu ordering (up to 40 dishes)",
      "WhatsApp & email campaigns",
      "Campaign offers linked to dishes",
      "Google review prompt after ordering",
      "Dashboard, segments & campaign history",
      "Notifications & weekly report",
    ],
    notIncluded: [
      "Unlimited menu & menu promotions",
      "Revenue analytics",
      "AI food insights",
      "Best time to send",
      "Promo ROI",
      "2-week AI summary",
    ],
  },
  pro: {
    name: "pro",
    label: "Pro",
    price: "$40",
    priceNote: "per month",
    color: "orange",
    customers: 5000,
    campaigns: 20,
    menuItems: Infinity,
    features: [
      "1 month free",
      "Up to 5,000 customers",
      "20 campaigns per month",
      "Everything in Basic",
      "Unlimited menu & menu promotions",
      "Revenue analytics (campaign vs walk-in)",
      "AI food insights (best & unsold dishes)",
      "Best time to send campaigns",
      "Promo ROI (net of discounts & message costs)",
      "2-week AI summary with win-back button",
    ],
    notIncluded: [
      "Unlimited customers & campaigns",
      "Priority support",
    ],
  },
  premium: {
    name: "premium",
    label: "Premium",
    price: "$80",
    priceNote: "per month",
    color: "purple",
    customers: Infinity,
    campaigns: Infinity,
    menuItems: Infinity,
    features: [
      "1 month free",
      "Unlimited customers",
      "Unlimited campaigns",
      "Everything in Pro",
      "Priority support",
    ],
    notIncluded: [],
  },
};

const PLAN_ORDER: PlanTier[] = ["basic", "pro", "premium"];

const FEATURE_TIER_MAP: Record<string, PlanTier> = {
  dashboard:        "basic",
  checkin:          "basic",
  campaigns:        "basic",
  notifications:    "basic",
  customers:        "basic",
  menu:             "basic",     // Basic gets a limited menu (40 dishes)
  analytics:        "basic",
  menu_promotions:  "pro",
  revenue_analytics:"pro",
  ai_insights:      "pro",
  ai_timing:        "pro",
  promo_roi:        "pro",
  biweekly_summary: "pro",
};

// Old "starter" restaurants are treated as Basic
export function normaliseTier(tier?: string | null): PlanTier {
  return tier === "pro" || tier === "premium" ? tier : "basic";
}

export function canAccess(tier: PlanTier | string, feature: string): boolean {
  const required = FEATURE_TIER_MAP[feature];
  if (!required) return true;
  return PLAN_ORDER.indexOf(normaliseTier(tier)) >= PLAN_ORDER.indexOf(required);
}

export function getPlanLimits(tier: PlanTier): PlanLimits {
  const p = PLANS[normaliseTier(tier)];
  return { customers: p.customers, campaigns: p.campaigns, menuItems: p.menuItems };
}

export function isSuperAdmin(email: string | null | undefined): boolean {
  if (!email) return false;
  return email === process.env.NEXT_PUBLIC_SUPER_ADMIN_EMAIL;
}

export function getMonthsForPlan(_tier: PlanTier | string): number {
  return 1;
}

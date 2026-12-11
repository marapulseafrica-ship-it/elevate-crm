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

// Restaurants that need more than their plan allows contact the agency
export const AGENCY_WHATSAPP = "260966468562";
export function contactAgencyLink(what: string) {
  return `https://wa.me/${AGENCY_WHATSAPP}?text=${encodeURIComponent(`Hi ElevateAI, I'd like more ${what} on my plan.`)}`;
}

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
    customers: 250,
    campaigns: 2,
    menuItems: Infinity,
    features: [
      "1 month free",
      "Campaigns to up to 250 customers",
      "2 campaigns per month",
      "Staff portal: up to 5 staff & managers",
      "QR menu ordering — your whole menu",
      "Unlimited guest check-ins & WhatsApp opt-in",
      "WhatsApp & email campaigns",
      "Campaigns to all or inactive customers",
      "Campaign types: Win back, Promotion, Announcement",
      "Campaign offers linked to dishes",
      "Menu promotions (always-on discounts)",
      "Combo deals & family packages (2 live)",
      "Google review prompt after ordering",
      "Dashboard, segments & campaign history",
      "Notifications & weekly report",
    ],
    notIncluded: [
      "Lunch combos (set days & hours)",
      "Holiday & seasonal promotions",
      "Campaigns to loyal or returning customers",
      "Reward & Bring-a-friend campaigns",
      "Customer referrals: invite links with your own rewards",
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
    customers: 500,
    campaigns: 4,
    menuItems: Infinity,
    features: [
      "1 month free",
      "Campaigns to up to 500 customers",
      "4 campaigns per month",
      "Staff portal: up to 10 staff & managers",
      "Everything in Basic",
      "Target loyal & returning customers",
      "More campaign types: Reward loyal, Bring a friend, Holiday",
      "Customer referrals: invite links with your own rewards",
      "Up to 10 live combos + lunch combos (set days & hours)",
      "Holiday & seasonal promotions with menu banner & holiday calendar",
      "Revenue analytics (campaign vs walk-in)",
      "AI food insights (best & unsold dishes)",
      "Best time to send campaigns",
      "Promo ROI (net of discounts & message costs)",
      "2-week AI summary with win-back button",
    ],
    notIncluded: [
      "Happy Hour, Flash Sale & Custom campaigns",
      "Birthday, lost-customer & top-referrer campaigns",
      "Priority support",
    ],
  },
  premium: {
    name: "premium",
    label: "Premium",
    price: "$80",
    priceNote: "per month",
    color: "purple",
    customers: 1000,
    campaigns: 6,
    menuItems: Infinity,
    features: [
      "1 month free",
      "Campaigns to up to 1,000 customers",
      "6 campaigns per month",
      "Staff portal: up to 15 staff & managers",
      "Everything in Pro",
      "Unlimited combo deals",
      "Happy Hour campaigns (discounts at set hours)",
      "Flash Sale campaigns (countdown, one order per customer)",
      "Custom campaigns & custom customer groups",
      "Birthday campaigns & birthday-month targeting",
      "Target lost customers (90+ days) & top referrers",
      "Priority support (WhatsApp, same day)",
      "Need more? Contact ElevateAI for a custom plan",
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
  menu:             "basic",     // whole menu on every plan
  analytics:        "basic",
  menu_promotions:  "basic",   // always-on menu discounts on every plan
  combos:           "basic",   // Basic: 2 live combos, all-day only
  combo_timing:     "pro",     // lunch hours / day-of-week combos
  seasonal_promos:  "pro",     // scheduled holiday & seasonal promotions
  revenue_analytics:"pro",
  ai_insights:      "pro",
  ai_timing:        "pro",
  promo_roi:        "pro",
  biweekly_summary: "pro",
  referrals:        "pro",     // customer invite links, friend & referrer rewards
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

// Live combo deals per plan (null = no limit). Mirrors plan_combo_limit() in the database.
export function comboLimitFor(tier: PlanTier | string): number | null {
  const t = normaliseTier(tier);
  return t === "premium" ? null : t === "pro" ? 10 : 2;
}

export function getMonthsForPlan(_tier: PlanTier | string): number {
  return 1;
}

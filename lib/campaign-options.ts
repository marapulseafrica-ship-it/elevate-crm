// Which customer groups and campaign types each plan can use.
// Basic: everyone or inactive customers. Pro/Premium: targeted groups and more campaign types.
import type { PlanTier } from "@/lib/plans";

const ORDER: PlanTier[] = ["basic", "pro", "premium"];
const atLeast = (tier: string, min: PlanTier) =>
  ORDER.indexOf((ORDER.includes(tier as PlanTier) ? tier : "basic") as PlanTier) >= ORDER.indexOf(min);

export const CAMPAIGN_AUDIENCES: { id: string; label: string; minPlan: PlanTier; hint: string }[] = [
  { id: "all",                 label: "All Customers",          minPlan: "basic",   hint: "Everyone who can receive campaigns" },
  { id: "inactive_30d",        label: "Inactive (30+ days)",    minPlan: "basic",   hint: "Haven't visited in a month" },
  { id: "loyal",               label: "Loyal Customers",        minPlan: "pro",     hint: "5 or more visits" },
  { id: "new",                 label: "New Customers",          minPlan: "pro",     hint: "First visit" },
  { id: "returning",           label: "Returning Customers",    minPlan: "pro",     hint: "2–4 visits" },
  { id: "inactive_60d",        label: "Inactive (60+ days)",    minPlan: "pro",     hint: "Haven't visited in 2 months" },
  { id: "inactive_90d",        label: "Lost (90+ days)",        minPlan: "premium", hint: "Haven't visited in 3 months" },
  { id: "birthday_this_month", label: "Birthdays this month",   minPlan: "premium", hint: "Customers with a birthday this month" },
  { id: "referrers",           label: "Top referrers",          minPlan: "premium", hint: "Brought friends before" },
];

export const CAMPAIGN_TYPES: { id: string; label: string; minPlan: PlanTier; suggestion: string }[] = [
  { id: "win_back",       label: "Win Back Customers",     minPlan: "basic",   suggestion: "We've missed you! Come back this week and enjoy 15% off your meal." },
  { id: "promotion",      label: "Send Promotion",         minPlan: "basic",   suggestion: "This weekend only: 20% off all our main dishes. See you soon!" },
  { id: "general",        label: "Announcement",           minPlan: "basic",   suggestion: "Something new is on the menu! Come and try our new dish this week." },
  { id: "loyalty_reward", label: "Reward Loyal Customers", minPlan: "pro",     suggestion: "Thank you for being one of our regulars! Your next meal comes with a free drink on us." },
  { id: "welcome",        label: "Welcome New Customers",  minPlan: "pro",     suggestion: "Thanks for visiting us for the first time! Come back within 2 weeks for 10% off." },
  { id: "referral",       label: "Bring a Friend",         minPlan: "pro",     suggestion: "Bring a friend this week and you both get 10% off your meal." },
  { id: "seasonal",       label: "Holiday & Seasonal",     minPlan: "pro",     suggestion: "Celebrate the holiday with us! Enjoy our special festive offer this week — book your table now." },
  { id: "birthday",       label: "Birthday Treat",         minPlan: "premium", suggestion: "Happy birthday from all of us! Celebrate with us this month and get a free dessert." },
];

export function audienceAllowed(tier: string, id: string) {
  const a = CAMPAIGN_AUDIENCES.find((x) => x.id === id);
  return !!a && atLeast(tier, a.minPlan);
}
export function typeAllowed(tier: string, id: string) {
  const t = CAMPAIGN_TYPES.find((x) => x.id === id);
  return !!t && atLeast(tier, t.minPlan);
}
export const planLabel = (p: PlanTier) => (p === "premium" ? "Premium" : p === "pro" ? "Pro" : "Basic");

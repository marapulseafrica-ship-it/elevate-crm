// Which customer groups and campaign types each plan can use.
// Basic: everyone or inactive customers. Pro/Premium: targeted groups and more campaign types.
import type { PlanTier } from "@/lib/plans";

const ORDER: PlanTier[] = ["basic", "pro", "premium"];
const atLeast = (tier: string, min: PlanTier) =>
  ORDER.indexOf((ORDER.includes(tier as PlanTier) ? tier : "basic") as PlanTier) >= ORDER.indexOf(min);

export const CAMPAIGN_AUDIENCES: { id: string; label: string; minPlan: PlanTier; hint: string }[] = [
  { id: "all",                 label: "All Customers",          minPlan: "basic",   hint: "Everyone who can receive campaigns" },
  { id: "inactive_30d",        label: "Inactive (30–59 days)",  minPlan: "basic",   hint: "Away 1–2 months · gentle nudge" },
  { id: "loyal",               label: "Loyal Customers",        minPlan: "pro",     hint: "5 or more visits" },
  { id: "returning",           label: "Returning Customers",    minPlan: "pro",     hint: "2–4 visits" },
  { id: "inactive_60d",        label: "Inactive (60–89 days)",  minPlan: "pro",     hint: "Away 2–3 months · stronger offer" },
  { id: "inactive_90d",        label: "Lost (90+ days)",        minPlan: "premium", hint: "Away 3+ months · best offer" },
  { id: "birthday_this_month", label: "Birthdays this month",   minPlan: "premium", hint: "Customers with a birthday this month" },
  { id: "referrers",           label: "Top referrers",          minPlan: "premium", hint: "Brought friends before" },
  { id: "custom",              label: "Custom group",           minPlan: "premium", hint: "Your own rules: visits & days away" },
];

export const CAMPAIGN_TYPES: { id: string; label: string; minPlan: PlanTier; suggestion: string }[] = [
  { id: "win_back",       label: "Win Back Customers",     minPlan: "basic",   suggestion: "We've missed you! Come back this week and enjoy 15% off your meal." },
  { id: "promotion",      label: "Send Promotion",         minPlan: "basic",   suggestion: "This weekend only: 20% off all our main dishes. See you soon!" },
  { id: "general",        label: "Announcement",           minPlan: "basic",   suggestion: "Something new is on the menu! Come and try our new dish this week." },
  { id: "loyalty_reward", label: "Reward Loyal Customers", minPlan: "pro",     suggestion: "Thank you for being one of our regulars! Your next meal comes with a free drink on us." },
  { id: "referral",       label: "Bring a Friend",         minPlan: "pro",     suggestion: "Bring a friend! They get a discount on their first order and you get a reward when they visit. Share your link: {{referral_link}}" },
  { id: "seasonal",       label: "Holiday & Seasonal",     minPlan: "pro",     suggestion: "Celebrate the holiday with us! Enjoy our special festive offer this week — book your table now." },
  { id: "happy_hour",     label: "Happy Hour",             minPlan: "premium", suggestion: "Happy hour is on! 20% off selected meals and drinks from 15:00 to 17:00, Monday to Friday. See you soon!" },
  { id: "flash_sale",     label: "Flash Sale",             minPlan: "premium", suggestion: "⚡ Flash sale! 25% off selected meals for the next 3 hours only. Order now before it ends!" },
  { id: "custom",         label: "Custom Campaign",        minPlan: "premium", suggestion: "" },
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

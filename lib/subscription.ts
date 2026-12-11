// A subscription is expired when marked expired/cancelled, or when its end date has passed.
export function isSubscriptionExpired(r: { subscription_status?: string | null; subscription_expires_at?: string | null }): boolean {
  if (r.subscription_status === "expired" || r.subscription_status === "cancelled") return true;
  return !!r.subscription_expires_at && new Date(r.subscription_expires_at).getTime() < Date.now();
}

// Friendly text for limits enforced by the database.
export function friendlyDbError(message?: string | null): string {
  const m = message ?? "";
  if (m.includes("CAMPAIGN_LIMIT_REACHED")) return "You've used all the campaigns in your plan for this month (Basic 2, Pro 4, Premium 6). Upgrade in Billing, or contact ElevateAI if you need more.";
  if (m.includes("CUSTOMER_LIMIT_REACHED")) return "Your plan includes campaigns to Basic 250 / Pro 500 / Premium 1,000 customers. Upgrade in Billing, or contact ElevateAI if you need more.";
  if (m.includes("CAMPAIGN_TYPE_NEEDS_UPGRADE")) return "This campaign type isn't on your plan. Upgrade in Billing to use it.";
  if (m.includes("AUDIENCE_NEEDS_UPGRADE")) return "Sending to this customer group isn't on your plan. Upgrade in Billing to use it.";
  if (m.includes("MENU_LIMIT_REACHED")) return "You've reached your plan's dish limit (Basic 10, Pro 20, Premium 40). Remove a dish or upgrade in Billing.";
  if (m.includes("SUBSCRIPTION_EXPIRED")) return "Your subscription has expired. Renew in Billing to send campaigns.";
  return m || "Something went wrong. Please try again.";
}

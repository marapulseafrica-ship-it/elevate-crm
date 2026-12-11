// A subscription is expired when marked expired/cancelled, or when its end date has passed.
export function isSubscriptionExpired(r: { subscription_status?: string | null; subscription_expires_at?: string | null }): boolean {
  if (r.subscription_status === "expired" || r.subscription_status === "cancelled") return true;
  return !!r.subscription_expires_at && new Date(r.subscription_expires_at).getTime() < Date.now();
}

// Friendly text for limits enforced by the database.
export function friendlyDbError(message?: string | null): string {
  const m = message ?? "";
  if (m.includes("CAMPAIGN_LIMIT_REACHED")) return "You've used all the campaigns in your plan for this month. Upgrade in Billing to send more.";
  if (m.includes("CUSTOMER_LIMIT_REACHED")) return "You've reached your plan's customer limit. Upgrade in Billing to add more.";
  if (m.includes("MENU_LIMIT_REACHED")) return "You've reached your plan's dish limit (Basic 10, Pro 20, Premium 40). Remove a dish or upgrade in Billing.";
  if (m.includes("SUBSCRIPTION_EXPIRED")) return "Your subscription has expired. Renew in Billing to send campaigns.";
  return m || "Something went wrong. Please try again.";
}

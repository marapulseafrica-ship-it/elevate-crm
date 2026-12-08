import type { SupabaseClient } from "@supabase/supabase-js";
import { getBusinessNumber, makeOptinCode } from "@/lib/whatsapp";

const CODE_VALID_DAYS = 7;

// "Get offers on WhatsApp" link: wa.me to the restaurant's business number with a one-time code.
// Reuses the customer's unused, unexpired code so repeat page loads don't create new ones.
// Only offered when the restaurant's WhatsApp setup (incl. App Secret) is complete.
export async function getOrCreateOptin(
  db: SupabaseClient,
  restaurant: { id: string; name: string; whatsapp_phone_number_id: string | null; whatsapp_access_token: string | null; whatsapp_app_secret?: string | null },
  customerId: string
): Promise<{ link: string; code: string } | null> {
  if (!restaurant.whatsapp_phone_number_id || !restaurant.whatsapp_access_token || !restaurant.whatsapp_app_secret) return null;
  const businessNumber = await getBusinessNumber(restaurant);
  if (!businessNumber) return null;

  const since = new Date(Date.now() - (CODE_VALID_DAYS - 1) * 86400000).toISOString();
  const { data: existing } = await db
    .from("whatsapp_optin_codes")
    .select("code")
    .eq("restaurant_id", restaurant.id)
    .eq("customer_id", customerId)
    .is("used_at", null)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  let code = existing?.code as string | undefined;
  if (!code) {
    code = makeOptinCode();
    const { error } = await db.from("whatsapp_optin_codes").insert({ code, restaurant_id: restaurant.id, customer_id: customerId });
    if (error) return null;
  }
  const text = `Hi ${restaurant.name}! Please send me your offers on WhatsApp. Code: ${code}`;
  return { code, link: `https://wa.me/${businessNumber}?text=${encodeURIComponent(text)}` };
}

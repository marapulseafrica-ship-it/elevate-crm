import { createClient } from "@supabase/supabase-js";
import { notFound } from "next/navigation";
import { CheckinGate } from "@/components/checkin/checkin-gate";
import { referralsOn, cleanCode, dishScope } from "@/lib/referrals";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

interface Props {
  params: { slug: string };
  searchParams: { ref?: string };
}

export default async function CheckinPage({ params, searchParams }: Props) {
  const { data: restaurant } = await supabaseAdmin
    .from("restaurants")
    .select("id, name, logo_url, api_key, is_active, checkin_location_enabled, subscription_tier, referral_enabled, referral_friend_percent, referral_friend_items")
    .eq("slug", params.slug)
    .single();

  if (!restaurant || !restaurant.is_active) notFound();

  // Opened from a friend's invite link? Show who invited them and the welcome discount.
  let invite: { code: string; by: string; percent: number; scope: string } | null = null;
  const code = cleanCode(searchParams.ref);
  if (code && referralsOn(restaurant)) {
    const { data: referrer } = await supabaseAdmin
      .from("customers").select("name")
      .eq("restaurant_id", restaurant.id).eq("referral_code", code).maybeSingle();
    if (referrer) invite = {
      code, by: String(referrer.name ?? "A friend").split(" ")[0],
      percent: Number(restaurant.referral_friend_percent ?? 10),
      scope: await dishScope(supabaseAdmin, restaurant.referral_friend_items),
    };
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-50 to-orange-50 flex items-center justify-center p-4">
      <CheckinGate
        restaurantName={restaurant.name}
        logoUrl={restaurant.logo_url}
        apiKey={restaurant.api_key}
        slug={params.slug}
        locationEnabled={restaurant.checkin_location_enabled ?? false}
        invite={invite}
      />
    </main>
  );
}

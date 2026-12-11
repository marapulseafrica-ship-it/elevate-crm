import { Header } from "@/components/dashboard/header";
import { getCurrentRestaurant } from "@/lib/queries/restaurant";
import { createClient } from "@/lib/supabase/server";
import { normaliseTier } from "@/lib/plans";
import { StaffManager, type StaffRow } from "@/components/staff/staff-manager";

export const dynamic = "force-dynamic";

const LIMITS = { basic: 5, pro: 10, premium: 15 } as const;

export default async function StaffAccountsPage() {
  const restaurant = (await getCurrentRestaurant())!;
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: staff } = await supabase
    .from("restaurant_staff")
    .select("id, name, phone, role, is_active, must_change_pin, locked_until, last_login_at, created_at")
    .eq("restaurant_id", restaurant.id)
    .order("created_at");
  const base = process.env.NEXT_PUBLIC_BASE_URL ?? "https://elevate-crm-gamma.vercel.app";

  return (
    <>
      <Header title="Staff" searchPlaceholder="Search customers..." restaurantName={restaurant.name} userEmail={user?.email} restaurantId={restaurant.id} logoUrl={restaurant.logo_url} />
      <div className="p-4 md:p-6">
        <StaffManager
          rows={(staff ?? []) as StaffRow[]}
          limit={LIMITS[normaliseTier(restaurant.subscription_tier)]}
          portalUrl={`${base}/s/${restaurant.slug}`}
        />
      </div>
    </>
  );
}

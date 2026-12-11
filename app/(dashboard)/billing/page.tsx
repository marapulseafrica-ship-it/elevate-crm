import { isSubscriptionExpired } from "@/lib/subscription";
import { Header } from "@/components/dashboard/header";
import { Card } from "@/components/ui/card";
import { getCurrentRestaurant } from "@/lib/queries/restaurant";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdmin } from "@supabase/supabase-js";
import { PlanCard } from "@/components/billing/plan-card";
import { SetupServiceCard } from "@/components/billing/setup-service-card";
import { PLANS, isSuperAdmin, normaliseTier, setupFeeUsd, type PlanTier } from "@/lib/plans";
import { CheckCircle2, Clock } from "lucide-react";
import { format } from "date-fns";
import type { Payment } from "@/types/database";
import { getUsdRate } from "@/lib/fx";
import { getCountry, formatMoney } from "@/lib/countries";

const supabaseAdmin = createAdmin(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export default async function BillingPage() {
  const restaurant = (await getCurrentRestaurant())!;
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const superAdmin = isSuperAdmin(user?.email);
  const tier = normaliseTier(restaurant.subscription_tier);
  const isExpired = !superAdmin && isSubscriptionExpired(restaurant);

  const [{ data: payments }, { data: pendingPayments }] = await Promise.all([
    supabaseAdmin
      .from("payments")
      .select("*")
      .eq("restaurant_id", restaurant.id)
      .eq("status", "completed")
      .order("created_at", { ascending: false })
      .limit(10),
    supabaseAdmin
      .from("payments")
      .select("*")
      .eq("restaurant_id", restaurant.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(1),
  ]);

  const pendingPayment = pendingPayments?.[0] ?? null;
  const country = getCountry(restaurant.country);
  const fx = await getUsdRate(country.code);

  return (
    <>
      <Header
        title="Billing & Plans"
        searchPlaceholder="Search customers..."
        restaurantName={restaurant.name}
        userEmail={user?.email}
        restaurantId={restaurant.id}
        logoUrl={restaurant.logo_url}
      />

      <div className="p-4 md:p-6 space-y-6">

        {/* Super admin badge */}
        {superAdmin && (
          <div className="flex items-center gap-2 bg-purple-50 border border-purple-200 text-purple-700 text-sm px-4 py-3 rounded-lg">
            <CheckCircle2 className="w-4 h-4" />
            Super admin account — full access to all features, no billing required.
          </div>
        )}

        {/* Pending payment notice */}
        {pendingPayment && (
          <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 text-amber-700 text-sm px-4 py-3 rounded-lg">
            <Clock className="w-4 h-4 flex-shrink-0" />
            <span>
              Your payment for {pendingPayment.plan === "setup_fee" ? "WhatsApp & email setup" : <>the <span className="font-semibold capitalize">{pendingPayment.plan}</span> plan</>} is pending approval — submitted {format(new Date(pendingPayment.created_at), "d MMM 'at' HH:mm")}. We'll activate your plan within a few hours.
            </span>
          </div>
        )}

        {/* Current plan summary */}
        <Card className="p-6 bg-white">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-500 uppercase font-semibold tracking-wide mb-1">Current Plan</p>
              <h2 className="text-2xl font-bold capitalize">{superAdmin ? "Premium (Admin)" : tier}</h2>
              {!superAdmin && restaurant.subscription_expires_at && (
                <p className={`text-sm mt-1 ${isExpired ? "text-red-600 font-medium" : "text-slate-500"}`}>
                  {isExpired ? "Expired" : "Renews"} {format(new Date(restaurant.subscription_expires_at), "d MMMM yyyy")}
                </p>
              )}
            </div>
            {!superAdmin && (
              <div className="text-right">
                <p className="text-xs text-slate-500 mb-1">Status</p>
                <span className={`text-xs font-semibold px-2 py-1 rounded-full capitalize ${
                  isExpired ? "bg-red-100 text-red-700" : "bg-green-100 text-green-700"
                }`}>
                  {restaurant.subscription_status}
                </span>
              </div>
            )}
          </div>
        </Card>

        {/* Plan cards */}
        {!superAdmin && (
          <div>
            <h3 className="text-base font-semibold mb-4">Available Plans</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(Object.keys(PLANS) as PlanTier[]).map((planKey) => (
                <PlanCard
                  key={planKey}
                  plan={PLANS[planKey]}
                  isCurrent={tier === planKey}
                  isExpired={isExpired}
                  restaurantId={restaurant.id}
                  customerEmail={user?.email ?? ""}
                  customerName={restaurant.name}
                  countryCode={country.code}
                  usdRate={fx.rate}
                />
              ))}
            </div>
            <p className="text-xs text-slate-500 mt-4 text-center">
              Every plan starts with 1 month free. WhatsApp message charges are billed by Meta directly to your own Meta account; email is billed by Resend.
            </p>
            <p className="text-xs text-slate-400 mt-1 text-center">
              Payments processed via {country.paymentProvider} ({country.name}) · Prices shown in {country.currency} at today&apos;s rate: 1 USD = {formatMoney(fx.rate, country.currency, { decimals: country.currency === "UGX" ? 0 : 2 })}
            </p>
          </div>
        )}

        {/* Optional setup service */}
        {!superAdmin && (
          <SetupServiceCard
            feeUsd={setupFeeUsd(country.code)}
            restaurantId={restaurant.id}
            countryCode={country.code}
            usdRate={fx.rate}
            localLabel={formatMoney(Math.round(setupFeeUsd(country.code) * fx.rate), country.currency, { decimals: 0 })}
          />
        )}

        {/* Payment history */}
        {(payments ?? []).length > 0 && (
          <Card className="p-0 overflow-hidden bg-white">
            <div className="px-6 py-4 border-b">
              <h3 className="text-base font-semibold">Payment History</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px]">
                <thead>
                  <tr className="border-b text-xs text-slate-500 uppercase">
                    <th className="text-left font-medium px-6 py-3">Date</th>
                    <th className="text-left font-medium px-6 py-3">Plan</th>
                    <th className="text-left font-medium px-6 py-3">Amount</th>
                    <th className="text-left font-medium px-6 py-3">Method</th>
                  </tr>
                </thead>
                <tbody>
                  {(payments as Payment[]).map((p) => (
                    <tr key={p.id} className="border-b last:border-0">
                      <td className="px-6 py-4 text-sm text-slate-600">
                        {p.completed_at ? format(new Date(p.completed_at), "d MMM yyyy") : "—"}
                      </td>
                      <td className="px-6 py-4 text-sm font-medium capitalize">{p.plan}</td>
                      <td className="px-6 py-4 text-sm">
                        {(p as any).amount_local
                          ? formatMoney((p as any).amount_local, p.currency)
                          : (p as any).amount_zmw ? formatMoney((p as any).amount_zmw, "ZMW") : `$${p.amount_usd}`}
                      </td>
                      <td className="px-6 py-4 text-sm text-slate-600 capitalize">
                        {p.payment_method === "mobilemoney_mtn" ? "MTN Mobile Money" : p.payment_method === "mobilemoney_airtel" ? "Airtel Money" : p.payment_method?.replace(/_/g, " ") ?? "Mobile money"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
    </>
  );
}

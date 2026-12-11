import Link from "next/link";
import { Header } from "@/components/dashboard/header";
import { Card } from "@/components/ui/card";
import { getCurrentRestaurant } from "@/lib/queries/restaurant";
import { createClient } from "@/lib/supabase/server";
import { canAccess, isSuperAdmin, normaliseTier } from "@/lib/plans";
import { REFERRAL_MONTHLY_CAP } from "@/lib/referrals";
import { ReferralSettingsForm } from "@/components/referrals/referral-settings-form";
import { ReferralList, type ReferralRow } from "@/components/referrals/referral-list";
import { Gift, Lock } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function ReferralsPage() {
  const restaurant = (await getCurrentRestaurant())!;
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const allowed = isSuperAdmin(user?.email) || canAccess(normaliseTier(restaurant.subscription_tier), "referrals");
  const r = restaurant as any;

  const header = (
    <Header title="Referrals" searchPlaceholder="Search customers..." restaurantName={restaurant.name} userEmail={user?.email} restaurantId={restaurant.id} logoUrl={restaurant.logo_url} />
  );

  if (!allowed) {
    return (
      <>
        {header}
        <div className="p-4 md:p-6">
          <Card className="p-8 bg-white text-center max-w-xl mx-auto">
            <div className="w-12 h-12 rounded-full bg-orange-50 flex items-center justify-center mx-auto mb-3"><Lock className="w-5 h-5 text-orange-500" /></div>
            <h2 className="font-semibold text-lg">Customer referrals are on Pro and Premium</h2>
            <p className="text-sm text-slate-500 mt-2">
              Every customer gets their own invite link. Friends get a welcome discount on their first order, and the
              customer who invited them gets a reward once the friend actually comes in and their order is served.
            </p>
            <Link href="/billing" className="inline-block mt-5 bg-primary text-white text-sm font-semibold px-5 py-2.5 rounded-lg">Upgrade in Billing</Link>
          </Card>
        </div>
      </>
    );
  }

  const { data: rows } = await supabase
    .from("customer_referrals")
    .select("id, status, decided_via, created_at, decided_at, friend_reward_used_at, referrer_reward_used_at, referrer:customers!customer_referrals_referrer_id_fkey(name, phone), friend:customers!customer_referrals_friend_id_fkey(name, phone)")
    .eq("restaurant_id", restaurant.id)
    .order("created_at", { ascending: false })
    .limit(200);

  const list = (rows ?? []) as unknown as ReferralRow[];
  const { data: dishes } = await supabase
    .from("menu_items").select("id, name, price, menu_categories(name)")
    .eq("restaurant_id", restaurant.id).eq("is_available", true).order("name");
  const menu = (dishes ?? []).map((d: any) => ({ id: d.id as string, name: d.name as string, category: (d.menu_categories?.name as string) ?? "Other" }));
  const count = (s: string) => list.filter((x) => x.status === s).length;

  return (
    <>
      {header}
      <div className="p-4 md:p-6 space-y-4 md:space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: "Waiting for first order", value: count("pending") },
            { label: "Confirmed", value: count("confirmed") },
            { label: "Over monthly limit", value: count("capped") },
            { label: "Rejected", value: count("rejected") },
          ].map((s) => (
            <Card key={s.label} className="p-4 bg-white">
              <p className="text-xs text-slate-500">{s.label}</p>
              <p className="text-2xl font-bold mt-1">{s.value}</p>
            </Card>
          ))}
        </div>

        <ReferralSettingsForm
          restaurantId={restaurant.id}
          enabled={r.referral_enabled !== false}
          friendPercent={Number(r.referral_friend_percent ?? 10)}
          referrerPercent={Number(r.referral_referrer_percent ?? 10)}
          friendItems={(r.referral_friend_items ?? []) as string[]}
          referrerItems={(r.referral_referrer_items ?? []) as string[]}
          menu={menu}
        />

        <Card className="p-5 bg-white">
          <div className="flex items-center gap-2 mb-1"><Gift className="w-4 h-4 text-primary" /><h3 className="font-semibold">How referrals are checked</h3></div>
          <ul className="text-sm text-slate-600 list-disc pl-5 space-y-1">
            <li>Only a <b>new phone number</b> can be referred — existing customers can&apos;t be &quot;invited&quot;, and nobody can invite themselves.</li>
            <li>A referral is <b>confirmed when the friend&apos;s order is marked Completed</b> — proof they really came in. You can also confirm or reject by hand below.</li>
            <li>Each customer can earn at most <b>{REFERRAL_MONTHLY_CAP} rewards a month</b>; extra referrals show as &quot;Over monthly limit&quot;.</li>
            <li>Rewards are one-time discounts on the menu — on the whole menu or only the dishes you pick. They never stack with other offers: each dish gets the single best price. Combos are not discounted.</li>
          </ul>
        </Card>

        <ReferralList rows={list} />
      </div>
    </>
  );
}

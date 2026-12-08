import { currencyFor } from "@/lib/countries";
import { notFound, redirect } from "next/navigation";
import { verifyCheckinPass } from "@/lib/checkin-pass";
import { getOrCreateOptin } from "@/lib/optin";
import { createClient } from "@supabase/supabase-js";
import { MenuView } from "@/components/checkin/menu-view";
import type { MenuCategory, MenuItem, MenuPromotion } from "@/types/database";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

interface Props {
  params: { slug: string };
  searchParams: { t?: string };
}

export default async function MenuPage({ params, searchParams }: Props) {
  const { data: restaurant } = await supabaseAdmin
    .from("restaurants")
    .select("id, name, logo_url, is_active, google_review_url, country, whatsapp_phone_number_id, whatsapp_access_token, whatsapp_app_secret")
    .eq("slug", params.slug)
    .single();

  if (!restaurant || !restaurant.is_active) notFound();

  // The menu is only for customers who checked in: the signed pass says who they are.
  const pass = verifyCheckinPass(searchParams.t, restaurant.id);
  if (!pass) redirect(`/c/${params.slug}`);

  const { data: customer } = await supabaseAdmin
    .from("customers_with_segment")
    .select("id, name, phone, segment, opted_in_whatsapp")
    .eq("id", pass.c)
    .eq("restaurant_id", restaurant.id)
    .maybeSingle();
  if (!customer) redirect(`/c/${params.slug}`);

  // Not opted in yet? Offer the WhatsApp opt-in on the menu too.
  const optin = customer.opted_in_whatsapp ? null : await getOrCreateOptin(supabaseAdmin, restaurant, customer.id);

  const [{ data: categories }, { data: items }, { data: promotions }] = await Promise.all([
    supabaseAdmin
      .from("menu_categories")
      .select("*")
      .eq("restaurant_id", restaurant.id)
      .order("sort_order"),
    supabaseAdmin
      .from("menu_items")
      .select("*")
      .eq("restaurant_id", restaurant.id)
      .eq("is_available", true)
      .order("sort_order"),
    supabaseAdmin
      .from("menu_promotions")
      .select("*")
      .eq("restaurant_id", restaurant.id)
      .eq("is_active", true),
  ]);

  const customerName = customer.name ?? "Guest";
  const phone = customer.phone ?? "";
  const customerSegment = customer.segment ?? "new";

  // Only send promotions that are live AND meant for this customer's group
  const now = new Date().toISOString();
  const activePromos = (promotions ?? []).filter(
    (p: MenuPromotion) =>
      (!p.expires_at || p.expires_at > now) &&
      ((p as any).eligible_segment === "all" || !(p as any).eligible_segment || (p as any).eligible_segment === customerSegment)
  );

  return (
    <MenuView
      currency={currencyFor(restaurant.country)}
      restaurantName={restaurant.name}
      logoUrl={restaurant.logo_url}
      slug={params.slug}
      restaurantId={restaurant.id}
      googleReviewUrl={restaurant.google_review_url ?? null}
      customerName={customerName}
      phone={phone}
      categories={(categories ?? []) as MenuCategory[]}
      items={(items ?? []) as MenuItem[]}
      promotions={activePromos as MenuPromotion[]}
      customerSegment={customerSegment}
      pass={searchParams.t!}
      optinLink={optin?.link ?? null}
    />
  );
}

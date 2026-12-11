import { notFound } from "next/navigation";
import { getStaffSession, staffDb } from "@/lib/staff-session";
import { currencyFor } from "@/lib/countries";
import { StaffLogin } from "@/components/staff/staff-login";
import { StaffPortal } from "@/components/staff/staff-portal";
import { FirstPinScreen } from "@/components/staff/staff-set-pin";

export const dynamic = "force-dynamic";
export const metadata = { title: "Staff — Elevate" };

export default async function StaffPage({ params }: { params: { slug: string } }) {
  const { data: restaurant } = await staffDb().from("restaurants")
    .select("name, logo_url, country, is_active").eq("slug", params.slug).maybeSingle();
  if (!restaurant?.is_active) notFound();

  const session = await getStaffSession(params.slug);
  if (!session) {
    return <StaffLogin slug={params.slug} restaurantName={restaurant.name} logoUrl={restaurant.logo_url} />;
  }
  if (session.staff.mustChangePin) {
    return <FirstPinScreen restaurantName={session.restaurant.name} staffName={session.staff.name} />;
  }
  return (
    <StaffPortal
      slug={params.slug}
      restaurantName={session.restaurant.name}
      staffName={session.staff.name}
      role={session.staff.role}
      currency={currencyFor(session.restaurant.country)}
    />
  );
}

import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdmin } from "@supabase/supabase-js";
import { getCurrentRestaurant } from "@/lib/queries/restaurant";
import { createClient } from "@/lib/supabase/server";
import { getPlanLimits, isSuperAdmin, type PlanTier } from "@/lib/plans";
import { normalisePhone, isPlausiblePhone } from "@/lib/phone";
import { friendlyDbError } from "@/lib/subscription";

const supabaseAdmin = createAdmin(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// POST /api/customers — restaurant owner adds a customer by hand
export async function POST(req: NextRequest) {
  const restaurant = await getCurrentRestaurant();
  if (!restaurant) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }

  const name = String(body?.name ?? "").trim();
  const rawPhone = String(body?.phone ?? "").trim();
  const email = String(body?.email ?? "").trim();
  const birthday = String(body?.birthday ?? "").trim();
  const notes = String(body?.notes ?? "").trim();
  const optedIn = body?.optedInWhatsapp !== false;
  const optedInEmail = body?.optedInEmail !== false;
  const visitedToday = body?.visitedToday !== false;

  if (!name) return NextResponse.json({ error: "Please enter the customer's name." }, { status: 400 });
  if (!rawPhone) return NextResponse.json({ error: "Please enter a phone number." }, { status: 400 });

  const phone = normalisePhone(rawPhone, restaurant.country);
  if (!isPlausiblePhone(phone)) {
    return NextResponse.json({ error: "That phone number doesn't look right. Use a local number (e.g. 0772 123 456) or include the country code." }, { status: 400 });
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "That email address doesn't look right." }, { status: 400 });
  }
  if (birthday && !/^\d{4}-\d{2}-\d{2}$/.test(birthday)) {
    return NextResponse.json({ error: "Invalid birthday." }, { status: 400 });
  }

  // Plan customer limit
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const limits = getPlanLimits(restaurant.subscription_tier as PlanTier);
  if (!isSuperAdmin(user?.email) && limits.customers !== Infinity) {
    const { count } = await supabaseAdmin
      .from("customers").select("id", { count: "exact", head: true })
      .eq("restaurant_id", restaurant.id);
    if ((count ?? 0) >= limits.customers) {
      return NextResponse.json({ error: `You've reached your plan's ${limits.customers}-customer limit. Upgrade in Billing to add more.` }, { status: 403 });
    }
  }

  // Duplicate check (same number at this restaurant)
  const { data: existing } = await supabaseAdmin
    .from("customers").select("id, name")
    .eq("restaurant_id", restaurant.id).eq("phone", phone).maybeSingle();
  if (existing) {
    return NextResponse.json({ error: `${existing.name} is already a customer with ${phone}.`, customerId: existing.id }, { status: 409 });
  }

  const { data: customer, error } = await supabaseAdmin
    .from("customers")
    .insert({
      restaurant_id: restaurant.id,
      name,
      phone,
      email: email ? email.toLowerCase() : null,
      opted_in_email: !!email && optedInEmail,
      birthday: birthday || null,
      notes: notes || null,
      opted_in_whatsapp: optedIn,
    })
    .select("id")
    .single();

  if (error || !customer) {
    return NextResponse.json({ error: friendlyDbError(error?.message ?? "Could not save the customer.") }, { status: error?.message?.includes("LIMIT") ? 403 : 500 });
  }

  if (visitedToday) {
    await supabaseAdmin.from("visits").insert({
      customer_id: customer.id,
      restaurant_id: restaurant.id,
      source: "manual",
      visit_date: new Date().toISOString(),
    });
  }

  return NextResponse.json({ success: true, customerId: customer.id, phone });
}

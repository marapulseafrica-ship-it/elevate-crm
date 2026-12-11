import { NextRequest, NextResponse } from "next/server";
import { normalisePhone } from "@/lib/phone";
import { signCheckinPass, localDate, clientIp } from "@/lib/checkin-pass";
import { getOrCreateOptin } from "@/lib/optin";
import { referralsOn, cleanCode, inviteFor, dishScope } from "@/lib/referrals";

const NEW_CUSTOMERS_PER_IP_PER_HOUR = 50;
import { createClient } from "@supabase/supabase-js";
import { sendEmail } from "@/lib/email";
import { checkinEmail, customerMilestoneEmail, visitMilestoneEmail } from "@/lib/email-templates";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL ?? "https://elevate-crm-gamma.vercel.app";

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6_371_000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
  }

  const { api_key, name, phone, email, notes, lat, lng, birthday, ref } = body ?? {};

  if (!api_key || !name?.trim() || !phone?.trim()) {
    return NextResponse.json(
      { success: false, error: "api_key, name, and phone are required" },
      { status: 400 }
    );
  }

  // Resolve restaurant by api_key
  const { data: restaurant, error: restaurantErr } = await supabaseAdmin
    .from("restaurants")
    .select("id, name, email, slug, latitude, longitude, checkin_location_enabled, notification_preferences, country, timezone, whatsapp_phone_number_id, whatsapp_access_token, whatsapp_app_secret, subscription_tier, referral_enabled, referral_friend_percent, referral_referrer_percent, referral_friend_items, referral_referrer_items")
    .eq("api_key", api_key)
    .eq("is_active", true)
    .single();

  if (!restaurant) {
    return NextResponse.json(
      { success: false, error: restaurantErr?.message ?? "Invalid API key" },
      { status: 401 }
    );
  }

  const prefs = (restaurant.notification_preferences ?? {}) as Record<string, boolean>;
  const dashboardUrl = `${BASE_URL}/dashboard`;
  const settingsUrl = `${BASE_URL}/settings`;

  // Geolocation check
  if (restaurant.checkin_location_enabled && restaurant.latitude && restaurant.longitude) {
    if (lat == null || lng == null) {
      return NextResponse.json(
        { success: false, error: "Location required. Please allow location access and try again." },
        { status: 403 }
      );
    }
    const distanceM = haversineMeters(lat, lng, restaurant.latitude, restaurant.longitude);
    if (distanceM > 300) {
      return NextResponse.json(
        { success: false, error: "You must be at the restaurant to check in." },
        { status: 403 }
      );
    }
  }

  const normalisedPhone = normalisePhone(phone.trim(), restaurant.country);

  const tz = restaurant.timezone || "Africa/Lusaka";

  const { data: existingCustomer } = await supabaseAdmin
    .from("customers")
    .select("id, opted_in_whatsapp, total_visits, birthday")
    .eq("restaurant_id", restaurant.id)
    .eq("phone", normalisedPhone)
    .maybeSingle();

  // One visit per customer per day (restaurant's local date). Stops loyalty farming
  // by repeated check-ins; the customer still gets a menu pass so they can order.
  if (existingCustomer) {
    const { data: lastVisit } = await supabaseAdmin
      .from("visits")
      .select("visit_date")
      .eq("customer_id", existingCustomer.id)
      .order("visit_date", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (lastVisit && localDate(new Date(lastVisit.visit_date), tz) === localDate(new Date(), tz)) {
      const pass = signCheckinPass(existingCustomer.id, restaurant.id);
      const optin = existingCustomer.opted_in_whatsapp ? null : await createOptin(restaurant, existingCustomer.id);
      return NextResponse.json({
        success: true,
        already_checked_in: true,
        message: `You've already checked in today at ${restaurant.name}.`,
        restaurant_name: restaurant.name,
        is_new: false,
        visit_number: existingCustomer.total_visits ?? 1,
        pass: pass.token,
        pass_expires_at: pass.expiresAt,
        optin,
        invite: await inviteFor(supabaseAdmin, restaurant, existingCustomer.id),
      });
    }
  } else {
    // Limit how many NEW customers one network can register per hour (stops scripted fake sign-ups)
    const ip = clientIp(req.headers);
    const windowStart = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { data: recentRows, count: recent } = await supabaseAdmin
      .from("checkin_rate_log")
      .select("created_at", { count: "exact" })
      .eq("restaurant_id", restaurant.id)
      .eq("ip", ip)
      .gte("created_at", windowStart)
      .order("created_at", { ascending: true })
      .limit(1);
    if ((recent ?? 0) >= NEW_CUSTOMERS_PER_IP_PER_HOUR) {
      // The window frees up one hour after the oldest sign-up in it
      const resetAt = new Date(new Date(recentRows![0].created_at).getTime() + 60 * 60 * 1000);
      const resetTime = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(resetAt);
      return NextResponse.json(
        {
          success: false,
          error: `This Wi-Fi network has reached its limit of ${NEW_CUSTOMERS_PER_IP_PER_HOUR} new sign-ups per hour. New sign-ups open again at ${resetTime}. You can also switch to mobile data and try now, or ask a staff member.`,
          limit: NEW_CUSTOMERS_PER_IP_PER_HOUR,
          reset_at: resetAt.toISOString(),
        },
        { status: 429 }
      );
    }
    await supabaseAdmin.from("checkin_rate_log").insert({ restaurant_id: restaurant.id, ip });
  }

  const isExisting = !!existingCustomer;
  const upsertPayload: Record<string, any> = {
    restaurant_id: restaurant.id,
    phone: normalisedPhone,
    name: name.trim(),
  };
  // New customers only receive campaigns after confirming on WhatsApp (proves the number is theirs).
  // Existing customers keep their current choice; someone who replied STOP is never re-subscribed.
  if (!isExisting) upsertPayload.opted_in_whatsapp = false;
  if (!isExisting && notes?.trim()) upsertPayload.notes = notes.trim();
  // Giving an email at check-in = agreeing to email offers (shown on the form). Someone who
  // unsubscribed stays unsubscribed (email_unsubscribed_at is never cleared here).
  const cleanEmail = String(email ?? "").trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    upsertPayload.email = cleanEmail;
    upsertPayload.opted_in_email = true;
  }

  // Optional birthday (day + month only, "MM-DD"). Stored with year 2000 (a leap year, so 29 Feb works).
  // Only filled in if we don't already have one, so a typo can't overwrite a real date.
  const bd = typeof birthday === "string" ? birthday.match(/^(\d{2})-(\d{2})$/) : null;
  if (bd && !(existingCustomer as any)?.birthday) {
    const mm = Number(bd[1]), dd = Number(bd[2]);
    const valid = mm >= 1 && mm <= 12 && dd >= 1 && dd <= new Date(Date.UTC(2000, mm, 0)).getUTCDate();
    if (valid) upsertPayload.birthday = `2000-${bd[1]}-${bd[2]}`;
  }

  const { data: customers, error: upsertErr } = await supabaseAdmin
    .from("customers")
    .upsert(upsertPayload, { onConflict: "restaurant_id,phone", ignoreDuplicates: false })
    .select("id, total_visits");

  if (upsertErr?.message?.includes("CUSTOMER_LIMIT_REACHED")) {
    return NextResponse.json(
      { success: false, error: "Sorry, this restaurant can't register new guests right now. Please let a staff member know." },
      { status: 403 }
    );
  }

  if (upsertErr || !customers?.length) {
    return NextResponse.json(
      { success: false, error: upsertErr?.message ?? "Could not save customer — no row returned" },
      { status: 500 }
    );
  }

  const customerId = customers[0].id;
  const isNew = customers[0].total_visits === 0;

  // Referral: only a brand-new number can be referred (regulars can't be "invited"),
  // only on Pro/Premium, and never by themselves. The referral starts as pending and is
  // confirmed when this friend's order is completed (or by the owner).
  let invitedBy: string | null = null;
  const refCode = cleanCode(ref);
  if (refCode && !isExisting && referralsOn(restaurant)) {
    const { data: referrer } = await supabaseAdmin
      .from("customers").select("id, name, phone")
      .eq("restaurant_id", restaurant.id).eq("referral_code", refCode).maybeSingle();
    if (referrer && referrer.id !== customerId && referrer.phone !== normalisedPhone) {
      const { error: refErr } = await supabaseAdmin.from("customer_referrals").insert({
        restaurant_id: restaurant.id, referrer_id: referrer.id, friend_id: customerId,
      });
      if (!refErr) {
        await supabaseAdmin.from("customers").update({ referred_by_id: referrer.id }).eq("id", customerId);
        invitedBy = String(referrer.name ?? "a friend").split(" ")[0];
      }
    }
  }

  // Insert visit — capture ID for attribution
  const { data: visitRow } = await supabaseAdmin.from("visits").insert({
    customer_id: customerId,
    restaurant_id: restaurant.id,
    source: "qr_checkin",
    visit_date: new Date().toISOString(),
  }).select("id").single();
  const visitId = visitRow?.id ?? null;

  // Campaign attribution: check if this customer was sent an active campaign
  if (visitId) {
    try {
      const now = new Date().toISOString();

      // 1. Find campaign_log entries for this phone (sent/delivered/read)
      const { data: sentLogs } = await supabaseAdmin
        .from("campaign_logs")
        .select("campaign_id")
        .eq("phone_sent_to", normalisedPhone)
        .in("status", ["sent", "delivered", "read"]);

      if (sentLogs?.length) {
        const sentCampaignIds = Array.from(new Set(sentLogs.map((l: any) => l.campaign_id as string)));

        // 2. Narrow to campaigns for this restaurant that are still within window
        const { data: activeCampaigns } = await supabaseAdmin
          .from("campaigns")
          .select("id")
          .eq("restaurant_id", restaurant.id)
          .in("id", sentCampaignIds)
          .or(`ends_at.is.null,ends_at.gte.${now}`);

        if (activeCampaigns?.length) {
          const activeCampaignIds = activeCampaigns.map((c: any) => c.id as string);

          // 3. Insert one attribution row per active campaign per visit.
          //    UNIQUE(campaign_id, customer_id, visit_id) prevents duplicates
          //    if the API fires twice for the same scan.
          const newAttributions = activeCampaignIds.map((id) => ({
            campaign_id: id,
            customer_id: customerId,
            visit_id: visitId,
            restaurant_id: restaurant.id,
            attributed_at: now,
          }));

          await supabaseAdmin
            .from("campaign_attributions")
            .upsert(newAttributions, {
              onConflict: "campaign_id,customer_id,visit_id",
              ignoreDuplicates: true,
            });
        }
      }
    } catch {
      // Attribution failure must never block the check-in response
    }
  }

  // Fetch updated counts after trigger
  const [{ data: updatedCustomer }, { data: totalCustomersData }] = await Promise.all([
    supabaseAdmin.from("customers").select("total_visits").eq("id", customerId).single(),
    supabaseAdmin.from("customers").select("id", { count: "exact", head: true }).eq("restaurant_id", restaurant.id),
  ]);

  const visitNumber = updatedCustomer?.total_visits ?? customers[0].total_visits + 1;
  const totalCustomers = (totalCustomersData as any)?.count ?? 0;

  // In-app notification
  await supabaseAdmin.from("notifications").insert({
    restaurant_id: restaurant.id,
    type: "customer_checkin",
    title: isNew ? "New customer checked in!" : "Customer returned!",
    body: `${name.trim()} – Visit #${visitNumber}`,
    is_read: false,
  });

  const timeStr = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lusaka" });

  // Email: check-in notification
  if (prefs.notify_via_email !== false && prefs.email_on_checkin === true) {
    await sendEmail(
      restaurant.email,
      `${restaurant.name} — New check-in from ${name.trim()}`,
      checkinEmail({ restaurantName: restaurant.name, customerName: name.trim(), visitNumber, isNew, time: timeStr, dashboardUrl, settingsUrl })
    );
  }

  // Email: new customer milestone (every 20)
  if (isNew && prefs.notify_via_email !== false && prefs.email_on_customer_milestone !== false) {
    if (totalCustomers >= 20 && totalCustomers % 20 === 0) {
      const { count: newThisMonth } = await supabaseAdmin
        .from("customers")
        .select("*", { count: "exact", head: true })
        .eq("restaurant_id", restaurant.id)
        .gte("created_at", new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString());

      const { count: loyalCount } = await supabaseAdmin
        .from("customers")
        .select("*", { count: "exact", head: true })
        .eq("restaurant_id", restaurant.id)
        .gte("total_visits", 5);

      await sendEmail(
        restaurant.email,
        `🎉 ${restaurant.name} just hit ${totalCustomers} customers — milestone reached!`,
        customerMilestoneEmail({
          restaurantName: restaurant.name,
          totalCustomers,
          newThisMonth: newThisMonth ?? 0,
          loyalCustomers: loyalCount ?? 0,
          nextMilestone: totalCustomers + 20,
          dashboardUrl,
          settingsUrl,
        })
      );
    }
  }

  // Email: visit milestone (every 20 return visits today)
  if (!isNew && prefs.notify_via_email !== false && prefs.email_on_visit_milestone !== false) {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const { count: returnVisitsToday } = await supabaseAdmin
      .from("visits")
      .select("v.id", { count: "exact", head: true })
      .eq("restaurant_id", restaurant.id)
      .gte("visit_date", todayStart.toISOString())
      .gt("customers.total_visits", 1);

    // Simpler: count all visits today for customers with total_visits > 1
    const { data: todayVisits } = await supabaseAdmin
      .from("visits")
      .select("customer_id")
      .eq("restaurant_id", restaurant.id)
      .gte("visit_date", todayStart.toISOString());

    const uniqueCustomerIds = Array.from(new Set((todayVisits ?? []).map((v: any) => v.customer_id)));
    // Count how many of today's visitors are returning (total_visits > 1 after this visit)
    const returnCount = uniqueCustomerIds.length;

    if (returnCount > 0 && returnCount % 20 === 0) {
      const { count: newTodayCount } = await supabaseAdmin
        .from("customers")
        .select("*", { count: "exact", head: true })
        .eq("restaurant_id", restaurant.id)
        .gte("created_at", todayStart.toISOString());

      await sendEmail(
        restaurant.email,
        `🔥 ${restaurant.name} — ${returnCount} loyal customers came back today`,
        visitMilestoneEmail({
          restaurantName: restaurant.name,
          returnVisits: returnCount,
          newCheckins: newTodayCount ?? 0,
          totalVisits: (todayVisits ?? []).length,
          dashboardUrl,
          settingsUrl,
        })
      );
    }
  }

  const pass = signCheckinPass(customerId, restaurant.id);
  const alreadyOptedIn = isExisting && !!existingCustomer?.opted_in_whatsapp;
  const optin = alreadyOptedIn ? null : await createOptin(restaurant, customerId);

  return NextResponse.json({
    success: true,
    message: `Welcome, ${name.trim()}! Check-in recorded at ${restaurant.name}.`,
    restaurant_name: restaurant.name,
    is_new: isNew,
    visit_number: visitNumber,
    pass: pass.token,
    pass_expires_at: pass.expiresAt,
    optin,
    invite: await inviteFor(supabaseAdmin, restaurant, customerId),
    invited_by: invitedBy,
    welcome_percent: invitedBy ? Number(restaurant.referral_friend_percent ?? 10) : null,
    welcome_scope: invitedBy ? await dishScope(supabaseAdmin, (restaurant as any).referral_friend_items) : null,
  });
}

async function createOptin(restaurant: any, customerId: string) {
  return getOrCreateOptin(supabaseAdmin, restaurant, customerId);
}

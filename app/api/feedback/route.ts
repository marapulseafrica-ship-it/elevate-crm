import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyCheckinPass } from "@/lib/checkin-pass";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: Request) {
  try {
    const { pass: passToken, order_id, rating, comment } = await req.json();
    const score = Number(rating);

    if (!order_id || !score) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }
    if (!Number.isInteger(score) || score < 1 || score > 5) {
      return NextResponse.json({ error: "Rating must be between 1 and 5" }, { status: 400 });
    }

    // Only the customer who placed the order (checked-in pass) can rate it, once
    const pass = verifyCheckinPass(passToken);
    if (!pass) return NextResponse.json({ error: "Please check in again to rate your order." }, { status: 401 });

    const { data: order } = await supabaseAdmin
      .from("orders")
      .select("customer_id, restaurant_id")
      .eq("id", order_id)
      .maybeSingle();
    if (!order || order.customer_id !== pass.c || order.restaurant_id !== pass.r) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    // One rating per order: the comment step (for low ratings) updates the same rating
    const newComment = typeof comment === "string" ? comment.trim().slice(0, 1000) || null : null;
    const { data: existing } = await supabaseAdmin
      .from("order_feedback").select("id, comment").eq("order_id", order_id).maybeSingle();

    const row = {
      order_id,
      restaurant_id: order.restaurant_id,
      customer_id: order.customer_id,
      rating: score,
      comment: newComment ?? existing?.comment ?? null,
      is_public: score >= 4,
    };
    const { error } = existing
      ? await supabaseAdmin.from("order_feedback").update(row).eq("id", existing.id)
      : await supabaseAdmin.from("order_feedback").insert(row);
    if (error) return NextResponse.json({ error: "Could not save your rating." }, { status: 500 });

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

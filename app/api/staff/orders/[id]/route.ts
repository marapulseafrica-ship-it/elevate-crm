import { NextRequest, NextResponse } from "next/server";
import { requireStaff, staffDb } from "@/lib/staff-session";

const MESSAGES: Record<string, string> = {
  PAYMENT_METHOD_REQUIRED: "Choose how the customer paid.",
  REASON_REQUIRED: "Write a short reason for cancelling.",
  ORDER_ALREADY_CLOSED: "This order is already finished.",
  ALREADY_CONFIRMED: "This order was already confirmed.",
  ORDER_NOT_FOUND: "Order not found.",
  NOT_ALLOWED: "Please sign in again.",
};

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireStaff();
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { session } = auth;
  const { action, method, reason } = await req.json().catch(() => ({}));
  if (!["confirm", "complete", "cancel"].includes(action)) return NextResponse.json({ error: "Unknown action." }, { status: 400 });

  const { data, error } = await staffDb().rpc("staff_order_action", {
    p_staff_id: session.staff.id, p_order_id: params.id, p_action: action,
    p_method: method ?? null, p_reason: reason ?? null,
  });
  if (error) {
    const key = Object.keys(MESSAGES).find((k) => error.message.includes(k));
    return NextResponse.json({ error: key ? MESSAGES[key] : "Could not update the order." }, { status: 400 });
  }
  return NextResponse.json({ ok: true, status: data });
}

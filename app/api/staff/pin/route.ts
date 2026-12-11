import { NextRequest, NextResponse } from "next/server";
import { getStaffSession, staffDb, signStaffSession, STAFF_COOKIE } from "@/lib/staff-session";

const MESSAGES: Record<string, string> = {
  PIN_MUST_BE_4_DIGITS: "Your PIN must be exactly 4 digits.",
  PIN_TOO_EASY: "That PIN is too easy to guess (like 1111 or 1234). Choose another.",
  PIN_SAME_AS_OLD: "Choose a different PIN from the one you were given.",
  CURRENT_PIN_WRONG: "Your current PIN is wrong.",
};

// Staff choose their own private PIN (required on first sign-in, optional later)
export async function POST(req: NextRequest) {
  const session = await getStaffSession();
  if (!session) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { current, pin, confirm } = await req.json().catch(() => ({}));
  if (pin !== confirm) return NextResponse.json({ error: "The two PINs don't match." }, { status: 400 });

  const { data: version, error } = await staffDb().rpc("staff_change_own_pin", {
    p_staff_id: session.staff.id, p_current: current ?? null, p_new: String(pin ?? ""),
  });
  if (error) {
    const key = Object.keys(MESSAGES).find((k) => error.message.includes(k));
    return NextResponse.json({ error: key ? MESSAGES[key] : "Could not change your PIN." }, { status: 400 });
  }
  // Other devices are signed out; this one gets a fresh session
  const { token, maxAge } = signStaffSession(session.staff.id, session.restaurant.id, Number(version));
  const res = NextResponse.json({ ok: true });
  res.cookies.set(STAFF_COOKIE, token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge });
  return res;
}

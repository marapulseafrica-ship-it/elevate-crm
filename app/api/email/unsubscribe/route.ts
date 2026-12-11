import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { validUnsubscribe } from "@/lib/unsubscribe";

const db = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

async function unsubscribe(c: string | null, t: string | null) {
  if (!validUnsubscribe(c, t)) return null;
  const { data } = await db().from("customers")
    .update({ email_unsubscribed_at: new Date().toISOString(), opted_in_email: false })
    .eq("id", c!).select("restaurants(name)").maybeSingle();
  return (data as any)?.restaurants?.name ?? "the restaurant";
}

function page(title: string, text: string) {
  return new NextResponse(
    `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
     <body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#f4f4f5;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0">
     <div style="background:#fff;border-radius:16px;padding:32px;max-width:380px;text-align:center;border:1px solid #e5e7eb">
     <h1 style="font-size:20px;margin:0 0 8px">${title}</h1><p style="color:#6b7280;margin:0">${text}</p></div></body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}

// Link in the email footer
export async function GET(req: NextRequest) {
  const name = await unsubscribe(req.nextUrl.searchParams.get("c"), req.nextUrl.searchParams.get("t"));
  if (!name) return page("Link not valid", "This unsubscribe link is broken or incomplete.");
  return page("You're unsubscribed", `You won't get any more emails from ${name.replace(/</g, "")}.`);
}

// One-click unsubscribe from Gmail / Outlook (List-Unsubscribe-Post)
export async function POST(req: NextRequest) {
  const name = await unsubscribe(req.nextUrl.searchParams.get("c"), req.nextUrl.searchParams.get("t"));
  return NextResponse.json({ ok: !!name });
}

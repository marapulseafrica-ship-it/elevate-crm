import { currencyFor } from "@/lib/countries";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import Anthropic from "@anthropic-ai/sdk";
import { getCurrentRestaurant } from "@/lib/queries/restaurant";

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! });

interface Perf {
  item_id: string; item_name: string; category: string | null; price: number;
  total_quantity: number; total_revenue: number; order_count: number; last7_quantity: number;
}

export async function POST(_req: NextRequest) {
  try {
    const restaurant = await getCurrentRestaurant();
    if (!restaurant) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const currency = currencyFor(restaurant.country);

    const { data, error } = await createClient().rpc("get_menu_item_performance", { p_restaurant_id: restaurant.id, p_days: 30 });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const items = ((data ?? []) as Perf[]).map((i) => ({ ...i, total_quantity: Number(i.total_quantity), last7_quantity: Number(i.last7_quantity), total_revenue: Number(i.total_revenue), price: Number(i.price) }));
    const sold = items.filter((i) => i.total_quantity > 0);
    const totalOrders = sold.reduce((t, i) => t + Number(i.order_count), 0);

    if (sold.length === 0) {
      return NextResponse.json({
        recommendations: "No completed orders in the last 30 days yet. Once customers order from your QR menu (and you mark orders as completed), insights will appear here.",
        top: [], slow: [], unsold: items.slice(0, 10).map((i) => i.item_name), sellingFast: [], totalDishes: items.length, sampleOrders: 0,
      });
    }

    const top5 = sold.slice(0, 5);
    const unsold = items.filter((i) => i.total_quantity === 0);
    const slow5 = sold.slice(-5).reverse().filter((i) => !top5.some((t) => t.item_id === i.item_id));
    // "Selling fast": top sellers whose last 7 days are at or above their 30-day weekly pace
    const sellingFast = top5.filter((i) => i.last7_quantity > 0 && i.last7_quantity >= (i.total_quantity / 30) * 7).map((i) => i.item_name);

    const line = (i: Perf) => `${i.item_name}${i.category ? ` (${i.category})` : ""}, ${currency} ${i.price} — ${i.total_quantity} sold, ${currency} ${Number(i.total_revenue).toFixed(0)}`;
    const prompt = `You are a practical restaurant advisor in ${restaurant.country === "UG" ? "Uganda" : "Zambia"}. Data from the restaurant's QR-menu orders, last 30 days (${totalOrders} orders, ${items.length} dishes on the menu):

TOP SELLERS:
${top5.map(line).join("\n")}

LOWEST SELLERS (sold at least once):
${slow5.length ? slow5.map(line).join("\n") : "none"}

NEVER ORDERED IN 30 DAYS (${unsold.length} dishes):
${unsold.slice(0, 12).map((i) => `${i.item_name}${i.category ? ` (${i.category})` : ""}, ${currency} ${i.price}`).join("\n") || "none"}

Give exactly 3 specific actions as bullet points (•), each under 30 words, naming the dishes: 1) how to sell more of a top seller (e.g. combo/upsell), 2) what to do with the never-ordered dishes (promote with a campaign offer, reprice, or remove), 3) one menu tip using the prices. ${totalOrders < 20 ? "Mention briefly that the data is still small." : ""} No intro.`;

    const message = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 320,
      messages: [{ role: "user", content: prompt }],
    });
    const recommendations = (message.content[0] as any).text ?? "";

    return NextResponse.json({
      recommendations, top: top5, slow: slow5, unsold: unsold.map((i) => i.item_name), sellingFast,
      totalDishes: items.length, sampleOrders: totalOrders,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Internal error" }, { status: 500 });
  }
}

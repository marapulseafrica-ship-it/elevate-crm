"use client";

import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";
import { Tag, TrendingUp, TrendingDown, Info } from "lucide-react";
import type { MenuPromotion } from "@/types/database";

interface Net {
  orders: number; customers: number; sales: number; avg_order: number; discount_given: number;
  usual_avg_order: number | null; whatsapp_sent: number; email_sent: number; msg_cost_each: number | null;
  first_time_customers: number;
}

interface Props {
  currency?: string;
  restaurantId: string;
}

export function PromoRoiTab({ currency = "ZMW", restaurantId }: Props) {
  const supabase = createClient();
  const [rows, setRows] = useState<{ promo: MenuPromotion; net: Net }[]>([]);
  const [loading, setLoading] = useState(true);
  const [msgCost, setMsgCost] = useState<string>("");
  const [savedCost, setSavedCost] = useState<number | null>(null);
  const money = (n: number) => `${currency} ${Math.round(Number(n)).toLocaleString()}`;

  const load = useCallback(async () => {
    setLoading(true);
    const { data: promos } = await supabase
      .from("menu_promotions").select("*").eq("restaurant_id", restaurantId).order("created_at", { ascending: false });
    if (!promos?.length) { setRows([]); setLoading(false); return; }
    const results = await Promise.all((promos as MenuPromotion[]).map(async (promo) => {
      const { data } = await supabase.rpc("get_promo_net", { p_restaurant_id: restaurantId, p_promotion_id: promo.id });
      return { promo, net: (data ?? {}) as Net };
    }));
    const cost = results[0]?.net?.msg_cost_each;
    setSavedCost(cost != null ? Number(cost) : null);
    setMsgCost(cost != null ? String(cost) : "");
    setRows(results);
    setLoading(false);
  }, [restaurantId, supabase]);

  useEffect(() => { load(); }, [load]);

  async function saveCost() {
    const v = msgCost.trim() === "" ? null : Number(msgCost);
    if (v != null && (isNaN(v) || v < 0)) return;
    await supabase.from("restaurants").update({ whatsapp_msg_cost: v }).eq("id", restaurantId);
    load();
  }

  return (
    <div className="space-y-4">
      <Card className="p-4 bg-white">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3 justify-between">
          <div className="text-sm">
            <p className="font-semibold text-slate-700">What does one WhatsApp campaign message cost you?</p>
            <p className="text-xs text-slate-500">Check your Meta billing (WhatsApp Manager → Insights). Used to subtract message costs. Email via your Resend free plan counts as free.</p>
          </div>
          <div className="flex gap-2 items-center">
            <span className="text-sm text-slate-500">{currency}</span>
            <input value={msgCost} onChange={(e) => setMsgCost(e.target.value)} inputMode="decimal" placeholder="e.g. 0.60"
              className="w-24 border rounded-md px-2 py-1.5 text-sm" />
            <button onClick={saveCost} className="bg-slate-900 text-white text-sm font-semibold px-3 py-1.5 rounded-md">Save</button>
          </div>
        </div>
      </Card>

      {loading ? (
        <Card className="p-8 text-center text-sm text-slate-500 bg-white">Loading…</Card>
      ) : rows.length === 0 ? (
        <Card className="p-12 text-center bg-white">
          <Tag className="w-10 h-10 text-slate-200 mx-auto mb-3" />
          <p className="text-sm text-slate-500">No promotions yet. Add an offer to a campaign or create one under Menu → Promotions.</p>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {rows.map(({ promo, net }) => {
            const msgCostTotal = savedCost != null ? Number(net.whatsapp_sent ?? 0) * savedCost : null;
            const netValue = Number(net.sales) - Number(net.discount_given) - (msgCostTotal ?? 0);
            const extra = net.usual_avg_order != null ? Number(net.avg_order) - Number(net.usual_avg_order) : null;
            return (
              <Card key={promo.id} className="p-5 bg-white space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-800">{promo.title}</p>
                    <p className="text-xs text-slate-400">
                      {promo.discount_type === "percent" ? `${promo.discount_value}%` : `${currency} ${promo.discount_value}`} off
                      {(promo as any).campaign_id ? " · campaign offer" : ` · ${promo.eligible_segment} customers`}
                    </p>
                  </div>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${promo.is_active ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-500"}`}>
                    {promo.is_active ? "Active" : "Ended"}
                  </span>
                </div>

                {Number(net.orders) === 0 ? (
                  <p className="text-sm text-slate-400">No orders have used this offer yet.</p>
                ) : (
                  <>
                    <div className="text-sm divide-y">
                      <Row label={`Sales from ${net.orders} order${net.orders > 1 ? "s" : ""} (${net.customers} customer${net.customers > 1 ? "s" : ""})`} value={money(net.sales)} />
                      <Row label="− Discount given away" value={`−${money(net.discount_given)}`} muted />
                      <Row
                        label={`− WhatsApp messages (${net.whatsapp_sent ?? 0} sent)`}
                        value={msgCostTotal == null ? (net.whatsapp_sent ? "set cost ↑" : money(0)) : `−${money(msgCostTotal)}`}
                        muted
                      />
                      <Row label="Net revenue" value={money(netValue)} bold />
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs">
                      {extra != null && (
                        <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-md ${extra >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600"}`}>
                          {extra >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                          {extra >= 0 ? "+" : "−"}{money(Math.abs(extra))} per order vs their usual
                        </span>
                      )}
                      {Number(net.first_time_customers) > 0 && (
                        <span className="px-2 py-1 rounded-md bg-blue-50 text-blue-700">{net.first_time_customers} first-time order{net.first_time_customers > 1 ? "s" : ""}</span>
                      )}
                      {Number(net.email_sent) > 0 && <span className="px-2 py-1 rounded-md bg-slate-100 text-slate-600">{net.email_sent} emails sent</span>}
                    </div>
                  </>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <p className="text-xs text-slate-400 flex items-start gap-1.5">
        <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        Counts completed QR-menu orders that used each offer. “Per order vs their usual” compares the same customers&apos; other orders, so you can see if the offer made them spend more.
      </p>
    </div>
  );
}

function Row({ label, value, bold, muted }: { label: string; value: string; bold?: boolean; muted?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 py-1.5 ${bold ? "font-bold text-slate-900" : muted ? "text-slate-500" : "text-slate-700"}`}>
      <span>{label}</span><span className="shrink-0">{value}</span>
    </div>
  );
}

"use client";

import { useState, useEffect, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ShoppingBag, Clock, CheckCircle, XCircle, RefreshCw } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import type { Order, OrderItem, OrderStatus, PaymentMethod } from "@/types/database";
import { CashUp } from "@/components/staff/staff-portal";

interface OrderWithItems extends Order {
  items: OrderItem[];
  order_events?: { actor: string; action: string; note: string | null; created_at: string }[];
  server?: { name: string } | null;
}

const PAY_METHODS: { id: PaymentMethod; label: string }[] = [
  { id: "cash", label: "Cash" }, { id: "mtn", label: "MTN MoMo" }, { id: "airtel", label: "Airtel Money" },
  { id: "card", label: "Card" }, { id: "other", label: "Other" },
];

interface Props {
  currency?: string;
  restaurantId: string;
  onPendingCountChange?: (count: number) => void;
}

const statusColor: Record<OrderStatus, string> = {
  pending: "bg-yellow-100 text-yellow-700",
  confirmed: "bg-blue-100 text-blue-700",
  completed: "bg-green-100 text-green-700",
  cancelled: "bg-slate-100 text-slate-500",
};

export function OrdersTab({ currency = "ZMW", restaurantId, onPendingCountChange }: Props) {
  const supabase = createClient();
  const [orders, setOrders] = useState<OrderWithItems[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"active" | "all">("active");
  const [paying, setPaying] = useState<string | null>(null);
  const [summary, setSummary] = useState<any>(null);
  const [showCashUp, setShowCashUp] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from("orders")
      .select("*, items:order_items(*), order_events(actor, action, note, created_at), server:restaurant_staff!orders_served_by_staff_id_fkey(name)")
      .eq("restaurant_id", restaurantId)
      .order("created_at", { ascending: false })
      .limit(100);
    const loaded = (data as OrderWithItems[]) ?? [];
    setOrders(loaded);
    onPendingCountChange?.(loaded.filter((o) => o.status === "pending").length);
    const { data: day } = await supabase.rpc("owner_day_summary", { p_restaurant_id: restaurantId });
    setSummary(day ?? null);
    setLoading(false);
  }, [restaurantId, supabase]);

  useEffect(() => { load(); }, [load]);

  // Poll every 30s
  useEffect(() => {
    const interval = setInterval(load, 30_000);
    return () => clearInterval(interval);
  }, [load]);

  async function updateStatus(orderId: string, status: OrderStatus, extra: { payment_method?: PaymentMethod; cancel_reason?: string } = {}) {
    const patch: Record<string, unknown> = { status, ...extra };
    if (extra.payment_method) patch.paid_at = new Date().toISOString();
    await supabase.from("orders").update(patch).eq("id", orderId);
    setPaying(null);
    load();
  }

  function cancelOrder(orderId: string) {
    const reason = window.prompt("Reason for cancelling this order?");
    if (!reason || reason.trim().length < 3) return;
    updateStatus(orderId, "cancelled", { cancel_reason: reason.trim() });
  }

  const displayed = filter === "active"
    ? orders.filter((o) => o.status === "pending" || o.status === "confirmed")
    : orders;

  const pendingCount = orders.filter((o) => o.status === "pending").length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex gap-2">
          <button
            onClick={() => setFilter("active")}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${filter === "active" ? "bg-primary text-white" : "bg-white border text-slate-700 hover:bg-slate-50"}`}
          >
            Active{pendingCount > 0 && <span className="ml-1.5 bg-red-500 text-white text-xs rounded-full px-1.5">{pendingCount}</span>}
          </button>
          <button
            onClick={() => setFilter("all")}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${filter === "all" ? "bg-primary text-white" : "bg-white border text-slate-700 hover:bg-slate-50"}`}
          >
            All Orders
          </button>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          <RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      {summary && (
        <Card className="p-4 bg-white">
          <button onClick={() => setShowCashUp(!showCashUp)} className="w-full flex items-center justify-between text-sm">
            <span className="font-semibold">Today: {summary.completed} paid orders · {currency} {Number(summary.revenue).toFixed(2)}</span>
            <span className="text-xs text-primary">{showCashUp ? "Hide cash-up" : "Show cash-up"}</span>
          </button>
          {showCashUp && <div className="mt-3"><CashUp s={summary} currency={currency} /></div>}
        </Card>
      )}

      {loading && orders.length === 0 ? (
        <Card className="p-8 text-center bg-white">
          <p className="text-sm text-slate-500">Loading orders…</p>
        </Card>
      ) : displayed.length === 0 ? (
        <Card className="p-12 text-center bg-white">
          <ShoppingBag className="w-10 h-10 text-slate-200 mx-auto mb-3" />
          <p className="text-sm text-slate-500">{filter === "active" ? "No active orders right now." : "No orders yet."}</p>
        </Card>
      ) : (
        <div className="space-y-4">
          {displayed.map((order) => (
            <Card key={order.id} className={`p-5 bg-white ${order.status === "pending" ? "border-yellow-300 border-2" : ""}`}>
              <div className="flex items-start justify-between gap-3 mb-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-900">{order.customer_name}</span>
                    <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full font-medium">
                      Table {order.table_number}
                    </span>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-semibold capitalize ${statusColor[order.status]}`}>
                      {order.status}
                    </span>
                    {order.server?.name && <span className="text-xs text-blue-700 font-medium">Served by {order.server.name}</span>}
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {formatDistanceToNow(new Date(order.created_at), { addSuffix: true })}
                  </p>
                </div>
                <p className="text-lg font-bold text-orange-600 flex-shrink-0">{currency} {order.total_amount.toFixed(2)}</p>
              </div>

              {/* Items list */}
              <div className="bg-slate-50 rounded-lg p-3 mb-3 space-y-1">
                {(order.items ?? []).map((item) => (
                  <div key={item.id} className="flex justify-between text-sm">
                    <span className="text-slate-700">{item.item_name} <span className="text-slate-400">×{item.quantity}</span></span>
                    <span className="text-slate-900 font-medium">{currency} {item.subtotal.toFixed(2)}</span>
                  </div>
                ))}
              </div>

              {order.notes && (
                <p className="text-xs text-slate-500 italic mb-3">Note: {order.notes}</p>
              )}
              {order.status === "completed" && order.payment_method && (
                <p className="text-xs text-green-700 mb-2">Paid · {PAY_METHODS.find((m) => m.id === order.payment_method)?.label}</p>
              )}
              {order.cancel_reason && <p className="text-xs text-slate-600 mb-2">Cancel reason: {order.cancel_reason}</p>}
              {(order.order_events ?? []).length > 0 && (
                <p className="text-[11px] text-slate-400 mb-3">
                  {(order.order_events ?? []).sort((a, b) => a.created_at.localeCompare(b.created_at))
                    .map((e) => `${e.action} by ${e.actor} ${formatDistanceToNow(new Date(e.created_at), { addSuffix: true })}`).join(" · ")}
                </p>
              )}

              {/* Actions */}
              <div className="flex gap-2 flex-wrap">
                {order.status === "pending" && (
                  <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white" onClick={() => updateStatus(order.id, "confirmed")}>
                    <CheckCircle className="w-3.5 h-3.5 mr-1" /> Confirm
                  </Button>
                )}
                {(order.status === "pending" || order.status === "confirmed") && (paying === order.id ? (
                  <div className="flex flex-wrap gap-1.5 items-center">
                    <span className="text-xs text-slate-500">Paid with:</span>
                    {PAY_METHODS.map((m) => (
                      <button key={m.id} onClick={() => updateStatus(order.id, "completed", { payment_method: m.id })}
                        className="text-xs border border-green-200 bg-green-50 text-green-800 rounded-md px-2 py-1">{m.label}</button>
                    ))}
                    <button onClick={() => setPaying(null)} className="text-xs text-slate-500 px-1">Back</button>
                  </div>
                ) : (
                  <Button size="sm" className="bg-green-600 hover:bg-green-700 text-white" onClick={() => setPaying(order.id)}>
                    <CheckCircle className="w-3.5 h-3.5 mr-1" /> Paid &amp; complete
                  </Button>
                ))}
                {(order.status === "pending" || order.status === "confirmed") && (
                  <Button size="sm" variant="outline" className="text-red-600 border-red-200 hover:bg-red-50" onClick={() => cancelOrder(order.id)}>
                    <XCircle className="w-3.5 h-3.5 mr-1" /> Cancel
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

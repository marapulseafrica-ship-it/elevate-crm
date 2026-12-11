"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Sparkles, TrendingUp, TrendingDown, Flame, RefreshCw, Ban } from "lucide-react";

interface ItemStat {
  item_name: string;
  total_quantity: number;
  total_revenue: number;
  order_count: number;
}

interface InsightsData {
  recommendations: string;
  top: ItemStat[];
  slow: ItemStat[];
  unsold: string[];
  sellingFast: string[];
  totalDishes: number;
  sampleOrders: number;
}

interface Props {
  currency?: string;
  restaurantId: string;
}

export function AiInsightsTab({ currency = "ZMW", restaurantId }: Props) {
  const [data, setData] = useState<InsightsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/food-insights", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to load insights");
      setData(json);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-slate-800">AI Food Insights</h3>
          <p className="text-sm text-slate-500 mt-0.5">Powered by Claude — last 30 days of orders</p>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          <RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
          {data ? "Refresh" : "Generate Insights"}
        </Button>
      </div>

      {error && (
        <Card className="p-4 bg-red-50 border-red-200">
          <p className="text-sm text-red-600">{error}</p>
        </Card>
      )}

      {!data && !loading && (
        <Card className="p-12 bg-white text-center">
          <Sparkles className="w-10 h-10 text-slate-200 mx-auto mb-3" />
          <p className="text-sm text-slate-500">Click "Generate Insights" to get AI-powered recommendations based on your sales data.</p>
        </Card>
      )}

      {loading && (
        <Card className="p-8 bg-white text-center">
          <p className="text-sm text-slate-500">Analysing your sales data…</p>
        </Card>
      )}

      {data && (
        <>
          <p className="text-xs text-slate-500">
            Based on {data.sampleOrders} QR-menu order{data.sampleOrders === 1 ? "" : "s"} in the last 30 days across {data.totalDishes} dishes.
            {data.sampleOrders > 0 && data.sampleOrders < 20 ? " Still a small sample — treat these as early signals." : ""}
          </p>

          {data.sellingFast.length > 0 && (
            <Card className="p-4 bg-orange-50 border-orange-200">
              <div className="flex items-center gap-2 mb-1">
                <Flame className="w-4 h-4 text-orange-600" />
                <p className="text-sm font-semibold text-orange-800">Selling fast this week</p>
              </div>
              <p className="text-xs text-orange-700">{data.sellingFast.join(", ")} — make sure the kitchen has enough.</p>
            </Card>
          )}

          {data.unsold.length > 0 && (
            <Card className="p-4 bg-slate-50 border-slate-200">
              <div className="flex items-center gap-2 mb-1">
                <Ban className="w-4 h-4 text-slate-500" />
                <p className="text-sm font-semibold text-slate-700">Not ordered in 30 days ({data.unsold.length})</p>
              </div>
              <p className="text-xs text-slate-600">{data.unsold.slice(0, 15).join(", ")}{data.unsold.length > 15 ? ` and ${data.unsold.length - 15} more` : ""}</p>
              <p className="text-[11px] text-slate-400 mt-1">Try one in a campaign offer, reprice it, or take it off the menu.</p>
            </Card>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Top sellers */}
            <Card className="p-5 bg-white">
              <div className="flex items-center gap-2 mb-3">
                <TrendingUp className="w-4 h-4 text-green-500" />
                <h4 className="font-semibold text-sm text-slate-700">Top Sellers (30 days)</h4>
              </div>
              <div className="space-y-2">
                {data.top.map((item, i) => (
                  <div key={item.item_name} className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-green-100 text-green-700 text-xs font-bold flex items-center justify-center flex-shrink-0">
                      {i + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate">{item.item_name}</p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="text-xs font-semibold text-slate-700">×{item.total_quantity}</p>
                      <p className="text-xs text-slate-400">{currency} {Number(item.total_revenue).toFixed(0)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            {/* Slow movers */}
            <Card className="p-5 bg-white">
              <div className="flex items-center gap-2 mb-3">
                <TrendingDown className="w-4 h-4 text-red-400" />
                <h4 className="font-semibold text-sm text-slate-700">Lowest sellers (30 days)</h4>
              </div>
              <div className="space-y-2">
                {data.slow.map((item, i) => (
                  <div key={item.item_name} className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-red-100 text-red-500 text-xs font-bold flex items-center justify-center flex-shrink-0">
                      {i + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate">{item.item_name}</p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="text-xs font-semibold text-slate-700">×{item.total_quantity}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* AI recommendations */}
          <Card className="p-5 bg-white">
            <div className="flex items-center gap-2 mb-3">
              <Sparkles className="w-4 h-4 text-purple-500" />
              <h4 className="font-semibold text-sm text-slate-700">AI Recommendations</h4>
            </div>
            <div className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
              {data.recommendations}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Sparkles, Clock, RefreshCw } from "lucide-react";

const SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function AiTimingCard() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/promo-timing", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      setData(json);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  const max = data?.dayTotals ? Math.max(1, ...data.dayTotals) : 1;

  return (
    <Card className="p-5 bg-gradient-to-br from-purple-50 to-white border-purple-100">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="bg-purple-100 p-2 rounded-lg">
            <Clock className="w-4 h-4 text-purple-600" />
          </div>
          <div>
            <h3 className="font-semibold text-sm text-slate-800">Best Time to Send</h3>
            <p className="text-xs text-slate-500">From your check-ins, orders and message reads</p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading} className="flex-shrink-0">
          {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
        </Button>
      </div>

      <div className="mt-3 space-y-3">
        {error && <p className="text-xs text-red-500">{error}</p>}
        {!data && !loading && (
          <p className="text-xs text-slate-400">Tap the sparkle button to see when your customers are most likely to act on a campaign.</p>
        )}
        {loading && <p className="text-xs text-slate-400 animate-pulse">Looking at your busiest times…</p>}
        {data && (
          <>
            <p className="text-sm text-slate-700 leading-relaxed">{data.message}</p>
            {data.dayTotals && (
              <div className="flex items-end gap-1.5 h-14">
                {data.dayTotals.map((n: number, d: number) => (
                  <div key={d} className="flex-1 flex flex-col items-center gap-1">
                    <div className={`w-full rounded-t ${data.best?.dayIndex === d ? "bg-purple-500" : "bg-purple-200"}`} style={{ height: `${Math.max(4, (n / max) * 40)}px` }} title={`${n} visits/orders`} />
                    <span className="text-[10px] text-slate-500">{SHORT[d]}</span>
                  </div>
                ))}
              </div>
            )}
            <p className="text-[11px] text-slate-400">
              Based on {data.basis?.checkins ?? 0} check-ins, {data.basis?.orders ?? 0} orders and {data.basis?.reads ?? 0} message reads
              {data.confidence ? ` · confidence: ${data.confidence}` : ""}
            </p>
          </>
        )}
      </div>
    </Card>
  );
}

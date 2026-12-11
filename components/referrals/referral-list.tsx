"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";

export interface ReferralRow {
  id: string;
  status: "pending" | "confirmed" | "rejected" | "capped";
  decided_via: string | null;
  created_at: string;
  decided_at: string | null;
  friend_reward_used_at: string | null;
  referrer_reward_used_at: string | null;
  referrer: { name: string | null; phone: string | null } | null;
  friend: { name: string | null; phone: string | null } | null;
}

const STATUS: Record<ReferralRow["status"], { label: string; cls: string }> = {
  pending:   { label: "Waiting for first order", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  confirmed: { label: "Confirmed",               cls: "bg-green-50 text-green-700 border-green-200" },
  capped:    { label: "Over monthly limit",      cls: "bg-slate-50 text-slate-600 border-slate-200" },
  rejected:  { label: "Rejected",                cls: "bg-red-50 text-red-700 border-red-200" },
};

const fmt = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "—");

export function ReferralList({ rows }: { rows: ReferralRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const decide = async (id: string, status: "confirmed" | "rejected") => {
    setBusy(id);
    setError(null);
    const { error } = await createClient().rpc("decide_referral", { p_id: id, p_status: status });
    setBusy(null);
    if (error) setError("Could not update that referral. Please try again.");
    else router.refresh();
  };

  return (
    <Card className="bg-white overflow-hidden">
      <div className="p-5 border-b">
        <h3 className="font-semibold">All referrals</h3>
        {error && <p className="text-sm text-red-600 mt-1">{error}</p>}
      </div>
      {rows.length === 0 ? (
        <p className="p-8 text-center text-sm text-slate-500">
          No referrals yet. Customers see their invite link after checking in and on the menu — or send a Bring a Friend campaign.
        </p>
      ) : (
        <div className="divide-y">
          {rows.map((r) => (
            <div key={r.id} className="p-4 flex flex-col md:flex-row md:items-center gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-sm">
                  <b>{r.referrer?.name ?? "Customer"}</b> <span className="text-slate-400">invited</span> <b>{r.friend?.name ?? "Customer"}</b>
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {r.friend?.phone} · joined {fmt(r.created_at)}
                  {r.decided_at && <> · {r.status === "rejected" ? "rejected" : "decided"} {fmt(r.decided_at)}{r.decided_via === "order_completed" ? " (order completed)" : r.decided_via === "owner" ? " (by you)" : ""}</>}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Friend&apos;s welcome gift: {r.friend_reward_used_at ? `used ${fmt(r.friend_reward_used_at)}` : "not used yet"}
                  {r.status === "confirmed" && <> · Inviter&apos;s reward: {r.referrer_reward_used_at ? `used ${fmt(r.referrer_reward_used_at)}` : "waiting on the menu"}</>}
                </p>
              </div>
              <span className={`text-xs font-medium border rounded-full px-2.5 py-1 self-start md:self-center ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
              <div className="flex gap-2">
                {r.status !== "confirmed" && r.status !== "capped" && (
                  <button disabled={busy === r.id} onClick={() => decide(r.id, "confirmed")} className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-green-600 text-white disabled:opacity-50">Confirm</button>
                )}
                {r.status !== "rejected" && !r.referrer_reward_used_at && (
                  <button disabled={busy === r.id} onClick={() => decide(r.id, "rejected")} className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-red-200 text-red-600 disabled:opacity-50">Reject</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

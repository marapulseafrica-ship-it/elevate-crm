"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";

interface Props {
  restaurantId: string;
  enabled: boolean;
  friendPercent: number;
  referrerPercent: number;
}

export function ReferralSettingsForm({ restaurantId, enabled: e0, friendPercent: f0, referrerPercent: r0 }: Props) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(e0);
  const [friend, setFriend] = useState(String(f0));
  const [referrer, setReferrer] = useState(String(r0));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async () => {
    const f = Number(friend), r = Number(referrer);
    if (!(f >= 1 && f <= 50) || !(r >= 1 && r <= 50)) {
      setMsg({ ok: false, text: "Rewards must be between 1% and 50%." });
      return;
    }
    setSaving(true);
    setMsg(null);
    const { error } = await createClient().from("restaurants")
      .update({ referral_enabled: enabled, referral_friend_percent: f, referral_referrer_percent: r })
      .eq("id", restaurantId);
    setSaving(false);
    setMsg(error ? { ok: false, text: "Could not save. Please try again." } : { ok: true, text: "Saved." });
    if (!error) router.refresh();
  };

  return (
    <Card className="p-5 bg-white">
      <div className="flex items-center justify-between gap-4 mb-4">
        <div>
          <h3 className="font-semibold">Your referral rewards</h3>
          <p className="text-xs text-slate-500">Customers see these on their invite card after checking in and on the menu.</p>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="w-4 h-4 accent-orange-500" />
          {enabled ? "On" : "Off"}
        </label>
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="friend-pct">Friend&apos;s welcome discount (first order)</Label>
          <div className="flex items-center gap-2">
            <Input id="friend-pct" type="number" min={1} max={50} value={friend} onChange={(e) => setFriend(e.target.value)} className="w-24" disabled={!enabled} />
            <span className="text-sm text-slate-500">% off</span>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ref-pct">Reward for the customer who invited them</Label>
          <div className="flex items-center gap-2">
            <Input id="ref-pct" type="number" min={1} max={50} value={referrer} onChange={(e) => setReferrer(e.target.value)} className="w-24" disabled={!enabled} />
            <span className="text-sm text-slate-500">% off one order, per confirmed friend</span>
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3 mt-4">
        <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
        {msg && <span className={`text-sm ${msg.ok ? "text-green-600" : "text-red-600"}`}>{msg.text}</span>}
      </div>
    </Card>
  );
}

"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";

interface Dish { id: string; name: string; category: string }

interface Props {
  restaurantId: string;
  enabled: boolean;
  friendPercent: number;
  referrerPercent: number;
  friendItems: string[];
  referrerItems: string[];
  menu: Dish[];
}

/** Whole menu, or only the dishes the owner ticks. Empty list = whole menu. */
function DishPicker({ menu, value, onChange, some, onSome, disabled }: { menu: Dish[]; value: string[]; onChange: (v: string[]) => void; some: boolean; onSome: (v: boolean) => void; disabled: boolean }) {
  const mode = some ? "some" : "all";
  const [query, setQuery] = useState("");
  const byCategory = useMemo(() => {
    const q = query.trim().toLowerCase();
    const groups = new Map<string, Dish[]>();
    for (const d of menu) {
      if (q && !d.name.toLowerCase().includes(q)) continue;
      groups.set(d.category, [...(groups.get(d.category) ?? []), d]);
    }
    return Array.from(groups.entries());
  }, [menu, query]);

  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);

  return (
    <div className="space-y-2">
      <div className="flex gap-2 text-sm">
        {(["all", "some"] as const).map((m) => (
          <button key={m} type="button" disabled={disabled}
            onClick={() => { onSome(m === "some"); if (m === "all") onChange([]); }}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${mode === m ? "bg-orange-50 border-orange-300 text-orange-700" : "border-slate-200 text-slate-600"} disabled:opacity-50`}>
            {m === "all" ? "Whole menu" : "Only some dishes"}
          </button>
        ))}
      </div>
      {mode === "some" && !disabled && (
        <div className="border rounded-lg">
          <div className="p-2 border-b flex items-center gap-2">
            <Input placeholder="Search dishes…" value={query} onChange={(e) => setQuery(e.target.value)} className="h-8 text-sm" />
            <span className="text-xs text-slate-500 whitespace-nowrap">{value.length} picked</span>
          </div>
          <div className="max-h-56 overflow-y-auto p-2 space-y-3">
            {byCategory.length === 0 && <p className="text-xs text-slate-500 p-2">No dishes found.</p>}
            {byCategory.map(([cat, dishes]) => (
              <div key={cat}>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1">{cat}</p>
                <div className="flex flex-wrap gap-1.5">
                  {dishes.map((d) => (
                    <button key={d.id} type="button" onClick={() => toggle(d.id)}
                      className={`text-xs px-2.5 py-1 rounded-full border ${value.includes(d.id) ? "bg-orange-500 border-orange-500 text-white" : "bg-white border-slate-200 text-slate-700"}`}>
                      {d.name}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {value.length === 0 && <p className="text-xs text-red-600 px-3 pb-2">Pick at least one dish, or choose Whole menu.</p>}
        </div>
      )}
    </div>
  );
}

export function ReferralSettingsForm({ restaurantId, enabled: e0, friendPercent: f0, referrerPercent: r0, friendItems: fi0, referrerItems: ri0, menu }: Props) {
  const router = useRouter();
  const available = new Set(menu.map((d) => d.id));
  const [enabled, setEnabled] = useState(e0);
  const [friend, setFriend] = useState(String(f0));
  const [referrer, setReferrer] = useState(String(r0));
  // Dishes that were removed from the menu since are dropped from the selection
  const [friendItems, setFriendItems] = useState(fi0.filter((id) => available.has(id)));
  const [referrerItems, setReferrerItems] = useState(ri0.filter((id) => available.has(id)));
  const [friendSome, setFriendSome] = useState(fi0.length > 0);
  const [referrerSome, setReferrerSome] = useState(ri0.length > 0);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async () => {
    const f = Number(friend), r = Number(referrer);
    if (!(f >= 1 && f <= 50) || !(r >= 1 && r <= 50)) {
      setMsg({ ok: false, text: "Rewards must be between 1% and 50%." });
      return;
    }
    if ((friendSome && friendItems.length === 0) || (referrerSome && referrerItems.length === 0)) {
      setMsg({ ok: false, text: "Pick at least one dish for each reward, or choose Whole menu." });
      return;
    }
    setSaving(true);
    setMsg(null);
    const { error } = await createClient().from("restaurants")
      .update({
        referral_enabled: enabled,
        referral_friend_percent: f,
        referral_referrer_percent: r,
        referral_friend_items: friendSome ? friendItems : [],
        referral_referrer_items: referrerSome ? referrerItems : [],
      })
      .eq("id", restaurantId);
    setSaving(false);
    setMsg(error ? { ok: false, text: "Could not save. Please try again." } : { ok: true, text: "Saved." });
    if (!error) router.refresh();
  };

  const section = (title: string, hint: string, pct: string, setPct: (v: string) => void, items: string[], setItems: (v: string[]) => void, some: boolean, setSome: (v: boolean) => void, id: string) => (
    <div className="space-y-2 rounded-xl border border-slate-100 p-4">
      <Label htmlFor={id}>{title}</Label>
      <div className="flex items-center gap-2">
        <Input id={id} type="number" min={1} max={50} value={pct} onChange={(e) => setPct(e.target.value)} className="w-24" disabled={!enabled} />
        <span className="text-sm text-slate-500">{hint}</span>
      </div>
      <p className="text-xs font-medium text-slate-600 pt-1">Which dishes?</p>
      <DishPicker menu={menu} value={items} disabled={!enabled} onChange={setItems} some={some} onSome={setSome} />
    </div>
  );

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
        {section("Friend's welcome discount (first order)", "% off", friend, setFriend, friendItems, setFriendItems, friendSome, setFriendSome, "friend-pct")}
        {section("Reward for the customer who invited them", "% off one order, per confirmed friend", referrer, setReferrer, referrerItems, setReferrerItems, referrerSome, setReferrerSome, "ref-pct")}
      </div>
      <div className="flex items-center gap-3 mt-4">
        <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
        {msg && <span className={`text-sm ${msg.ok ? "text-green-600" : "text-red-600"}`}>{msg.text}</span>}
      </div>
    </Card>
  );
}

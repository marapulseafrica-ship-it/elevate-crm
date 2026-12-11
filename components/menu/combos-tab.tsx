"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Plus, X, Search, Minus, Trash2, Pencil, Users, Clock, Lock } from "lucide-react";
import type { MenuItem } from "@/types/database";

const KINDS = [
  { id: "combo",  label: "Combo",          emoji: "🍔", example: "Burger + chips + drink" },
  { id: "couple", label: "Couple's meal",  emoji: "❤️", example: "2 mains + 2 drinks + dessert to share" },
  { id: "family", label: "Family package", emoji: "👨‍👩‍👧‍👦", example: "Whole chicken + 4 sides + 2L drink" },
  { id: "lunch",  label: "Lunch combo",    emoji: "🕛", example: "Main + drink, weekdays 11:00–15:00" },
];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

interface ComboItem { menu_item_id: string; quantity: number }
interface Combo {
  id: string; name: string; description: string | null; kind: string; serves: number | null; price: number;
  is_active: boolean; starts_at: string | null; ends_at: string | null; days_of_week: number[] | null;
  start_time: string | null; end_time: string | null; menu_combo_items: ComboItem[];
}

const empty = () => ({
  id: "", name: "", description: "", kind: "combo", serves: "", price: "", items: [] as ComboItem[],
  starts_at: "", ends_at: "", days: [] as number[], start_time: "", end_time: "",
});

export function CombosTab({ currency = "ZMW", restaurantId, menuItems, comboLimit, canTiming }: {
  currency?: string; restaurantId: string; menuItems: MenuItem[]; comboLimit: number | null; canTiming: boolean;
}) {
  const supabase = createClient();
  const [combos, setCombos] = useState<Combo[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<ReturnType<typeof empty> | null>(null);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const money = (n: number) => `${currency} ${Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  const itemById = useMemo(() => new Map(menuItems.map((m) => [m.id, m])), [menuItems]);

  async function load() {
    const { data } = await supabase.from("menu_combos").select("*, menu_combo_items(menu_item_id, quantity)")
      .eq("restaurant_id", restaurantId).order("created_at", { ascending: false });
    setCombos((data ?? []) as Combo[]);
    setLoading(false);
  }
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const normalPrice = (items: ComboItem[]) => items.reduce((t, i) => t + Number(itemById.get(i.menu_item_id)?.price ?? 0) * i.quantity, 0);
  const liveCount = combos.filter((c) => c.is_active).length;

  function errMsg(m: string) {
    if (m.includes("COMBO_LIMIT_REACHED")) return `Your plan allows ${comboLimit} live combos. Switch one off or upgrade in Billing.`;
    if (m.includes("COMBO_TIMING_NEEDS_PRO")) return "Lunch hours and day-of-week timing are on the Pro and Premium plans.";
    return m;
  }

  async function save() {
    if (!form) return;
    setError("");
    if (!form.name.trim()) { setError("Give the combo a name."); return; }
    if (form.items.length < 2 && !(form.items.length === 1 && form.items[0].quantity > 1)) { setError("Add at least 2 dishes (or more than one of a dish)."); return; }
    const price = Number(form.price);
    if (!(price > 0)) { setError("Set the combo price."); return; }
    if (form.start_time && form.end_time && form.start_time >= form.end_time) { setError("The end time must be after the start time."); return; }
    setSaving(true);
    const row: any = {
      restaurant_id: restaurantId, name: form.name.trim(), description: form.description.trim() || null, kind: form.kind,
      serves: form.serves ? Number(form.serves) : null, price,
      starts_at: form.starts_at ? new Date(form.starts_at).toISOString() : null,
      ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : null,
      days_of_week: canTiming && form.days.length ? form.days : null,
      start_time: canTiming && form.start_time ? form.start_time : null,
      end_time: canTiming && form.end_time ? form.end_time : null,
    };
    let comboId = form.id;
    if (comboId) {
      const { error } = await supabase.from("menu_combos").update(row).eq("id", comboId);
      if (error) { setSaving(false); setError(errMsg(error.message)); return; }
      await supabase.from("menu_combo_items").delete().eq("combo_id", comboId);
    } else {
      const { data, error } = await supabase.from("menu_combos").insert({ ...row, is_active: true }).select("id").single();
      if (error || !data) { setSaving(false); setError(errMsg(error?.message ?? "Could not save")); return; }
      comboId = data.id;
    }
    const { error: itemsErr } = await supabase.from("menu_combo_items").insert(form.items.map((i) => ({ ...i, combo_id: comboId })));
    setSaving(false);
    if (itemsErr) { setError(itemsErr.message); return; }
    setForm(null);
    load();
  }

  async function toggle(c: Combo) {
    const { error } = await supabase.from("menu_combos").update({ is_active: !c.is_active }).eq("id", c.id);
    if (error) { alert(errMsg(error.message)); return; }
    load();
  }
  async function remove(c: Combo) {
    if (!confirm(`Delete "${c.name}"?`)) return;
    await supabase.from("menu_combos").delete().eq("id", c.id);
    load();
  }

  function edit(c: Combo) {
    const local = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");
    setForm({
      id: c.id, name: c.name, description: c.description ?? "", kind: c.kind, serves: c.serves ? String(c.serves) : "", price: String(c.price),
      items: c.menu_combo_items.map((i) => ({ menu_item_id: i.menu_item_id, quantity: i.quantity })),
      starts_at: local(c.starts_at), ends_at: local(c.ends_at), days: c.days_of_week ?? [],
      start_time: c.start_time?.slice(0, 5) ?? "", end_time: c.end_time?.slice(0, 5) ?? "",
    });
    setError("");
  }

  function setQty(id: string, delta: number) {
    setForm((f) => {
      if (!f) return f;
      const cur = f.items.find((i) => i.menu_item_id === id);
      let items = f.items;
      if (!cur && delta > 0) items = [...items, { menu_item_id: id, quantity: 1 }];
      else if (cur) items = items.map((i) => (i.menu_item_id === id ? { ...i, quantity: i.quantity + delta } : i)).filter((i) => i.quantity > 0);
      return { ...f, items };
    });
  }

  const timingLabel = (c: Combo) => {
    const parts: string[] = [];
    if (c.days_of_week?.length) parts.push(c.days_of_week.length === 5 && !c.days_of_week.includes(0) && !c.days_of_week.includes(6) ? "Weekdays" : c.days_of_week.map((d) => DAYS[d]).join(", "));
    if (c.start_time && c.end_time) parts.push(`${c.start_time.slice(0, 5)}–${c.end_time.slice(0, 5)}`);
    if (c.ends_at) parts.push(`until ${new Date(c.ends_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`);
    return parts.join(" · ");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-slate-900">Combo Deals &amp; Family Packages</h3>
          <p className="text-xs text-slate-500 mt-0.5">Bundle dishes at one price — couple&apos;s meals, family packs, lunch combos. They show at the top of your QR menu with the saving.</p>
        </div>
        <Button onClick={() => { setForm(empty()); setError(""); }} disabled={comboLimit != null && liveCount >= comboLimit}>
          <Plus className="w-4 h-4 mr-1" /> New combo
        </Button>
      </div>

      {comboLimit != null && (
        <div className={`rounded-lg px-4 py-2.5 text-sm ${liveCount >= comboLimit ? "bg-amber-50 border border-amber-200 text-amber-800" : "bg-slate-50 border text-slate-600"}`}>
          <b>{liveCount} of {comboLimit}</b> live combos on your plan. {liveCount >= comboLimit && "Switch one off or "}
          <a href="/billing" className="underline font-semibold">upgrade for more</a>.
        </div>
      )}

      {loading ? <Card className="p-8 text-center text-sm text-slate-400 bg-white">Loading…</Card> : combos.length === 0 ? (
        <Card className="p-10 text-center bg-white">
          <p className="text-3xl mb-2">🍱</p>
          <p className="text-sm text-slate-600 font-medium">No combos yet</p>
          <p className="text-xs text-slate-400 mt-1">Ideas: {KINDS.map((k) => `${k.emoji} ${k.example}`).join(" · ")}</p>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {combos.map((c) => {
            const normal = normalPrice(c.menu_combo_items);
            const save = normal - Number(c.price);
            const kind = KINDS.find((k) => k.id === c.kind);
            return (
              <Card key={c.id} className={`p-4 bg-white ${c.is_active ? "" : "opacity-60"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500">{kind?.emoji} {kind?.label}{c.serves ? ` · serves ${c.serves}` : ""}</div>
                    <div className="font-semibold text-slate-800">{c.name}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-bold text-orange-600">{money(c.price)}</div>
                    {save > 0 && <div className="text-[11px] text-emerald-600 font-medium">save {money(save)}</div>}
                  </div>
                </div>
                <p className="text-xs text-slate-600 mt-1.5">
                  {c.menu_combo_items.map((i) => `${i.quantity}× ${itemById.get(i.menu_item_id)?.name ?? "removed dish"}`).join(", ")}
                </p>
                {timingLabel(c) && <p className="text-[11px] text-blue-600 mt-1 flex items-center gap-1"><Clock className="w-3 h-3" />{timingLabel(c)}</p>}
                <div className="flex items-center gap-2 mt-3">
                  <button onClick={() => toggle(c)} className={`text-xs font-semibold px-2.5 py-1 rounded-full ${c.is_active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                    {c.is_active ? "Live on menu" : "Off"}
                  </button>
                  <button onClick={() => edit(c)} className="p-1.5 text-slate-400 hover:text-slate-700"><Pencil className="w-4 h-4" /></button>
                  <button onClick={() => remove(c)} className="p-1.5 text-slate-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {form && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setForm(null)}>
          <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-xl w-full max-w-lg max-h-[92vh] overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold">{form.id ? "Edit combo" : "New combo"}</h3>
              <button onClick={() => setForm(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {KINDS.map((k) => (
                  <button key={k.id} type="button"
                    onClick={() => setForm((f) => f && ({
                      ...f, kind: k.id,
                      ...(k.id === "lunch" && canTiming && !f.start_time ? { start_time: "11:00", end_time: "15:00", days: [1, 2, 3, 4, 5] } : {}),
                      ...(k.id === "couple" && !f.serves ? { serves: "2" } : {}),
                      ...(k.id === "family" && !f.serves ? { serves: "4" } : {}),
                    }))}
                    className={`rounded-lg border-2 p-2 text-center text-xs ${form.kind === k.id ? "border-primary bg-primary/5" : "border-slate-200"}`}>
                    <div className="text-lg">{k.emoji}</div>{k.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <Label className="text-sm">Name *</Label>
                  <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Family Feast" className="mt-1" />
                </div>
                <div>
                  <Label className="text-sm">Serves</Label>
                  <div className="relative mt-1">
                    <Users className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <Input type="number" min={1} max={30} value={form.serves} onChange={(e) => setForm({ ...form, serves: e.target.value })} className="pl-7" />
                  </div>
                </div>
              </div>
              <div>
                <Label className="text-sm">Description (optional)</Label>
                <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Perfect for sharing" className="mt-1" />
              </div>

              <div>
                <Label className="text-sm">What&apos;s in it? *</Label>
                <div className="border rounded-lg mt-1 overflow-hidden">
                  <div className="flex items-center gap-2 px-3 py-2 border-b bg-slate-50">
                    <Search className="w-3.5 h-3.5 text-slate-400" />
                    <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search dishes…" className="flex-1 text-xs bg-transparent focus:outline-none" />
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y">
                    {menuItems.filter((m) => m.name.toLowerCase().includes(search.toLowerCase())).map((m) => {
                      const q = form.items.find((i) => i.menu_item_id === m.id)?.quantity ?? 0;
                      return (
                        <div key={m.id} className={`flex items-center gap-2 px-3 py-1.5 ${q ? "bg-orange-50" : ""}`}>
                          <span className="text-sm flex-1 text-slate-700">{m.name}</span>
                          <span className="text-xs text-slate-400">{money(Number(m.price))}</span>
                          <div className="flex items-center gap-1">
                            {q > 0 && <button type="button" onClick={() => setQty(m.id, -1)} className="w-6 h-6 rounded border flex items-center justify-center"><Minus className="w-3 h-3" /></button>}
                            {q > 0 && <span className="w-5 text-center text-sm font-semibold">{q}</span>}
                            <button type="button" onClick={() => setQty(m.id, 1)} className="w-6 h-6 rounded border flex items-center justify-center bg-white"><Plus className="w-3 h-3" /></button>
                          </div>
                        </div>
                      );
                    })}
                    {menuItems.length === 0 && <p className="text-xs text-slate-400 text-center py-4">Add dishes in Menu Items first.</p>}
                  </div>
                </div>
              </div>

              <div className="rounded-lg bg-slate-50 p-3 space-y-2">
                <div className="flex justify-between text-sm text-slate-600">
                  <span>Normal price of these dishes</span><span>{money(normalPrice(form.items))}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <Label className="text-sm">Combo price *</Label>
                  <Input type="number" min={0} step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className="w-32" />
                </div>
                {Number(form.price) > 0 && normalPrice(form.items) > Number(form.price) && (
                  <p className="text-xs text-emerald-700 font-medium text-right">
                    Customers save {money(normalPrice(form.items) - Number(form.price))} ({Math.round((1 - Number(form.price) / normalPrice(form.items)) * 100)}%)
                  </p>
                )}
                {Number(form.price) > 0 && normalPrice(form.items) > 0 && normalPrice(form.items) <= Number(form.price) && (
                  <p className="text-xs text-amber-700 text-right">The combo costs the same or more than buying the dishes separately.</p>
                )}
              </div>

              <div>
                <Label className="text-sm flex items-center gap-1.5">When is it available? {!canTiming && <span className="text-[10px] font-semibold bg-slate-100 text-slate-500 rounded px-1.5 py-0.5 inline-flex items-center gap-0.5"><Lock className="w-2.5 h-2.5" />Pro for days &amp; hours</span>}</Label>
                {canTiming && (
                  <>
                    <div className="flex gap-1 mt-1.5">
                      {DAYS.map((d, i) => (
                        <button key={d} type="button" onClick={() => setForm({ ...form, days: form.days.includes(i) ? form.days.filter((x) => x !== i) : [...form.days, i].sort() })}
                          className={`flex-1 text-xs py-1.5 rounded border ${form.days.includes(i) ? "bg-blue-600 border-blue-600 text-white" : "bg-white text-slate-600"}`}>{d}</button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 mt-2">
                      <Input type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} className="w-28" />
                      <span className="text-slate-400">–</span>
                      <Input type="time" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} className="w-28" />
                      <span className="text-[11px] text-slate-400">Leave empty for all day, every day</span>
                    </div>
                  </>
                )}
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <div>
                    <span className="text-[11px] text-slate-500">From (optional)</span>
                    <Input type="datetime-local" value={form.starts_at} onChange={(e) => setForm({ ...form, starts_at: e.target.value })} />
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500">Until (optional)</span>
                    <Input type="datetime-local" value={form.ends_at} onChange={(e) => setForm({ ...form, ends_at: e.target.value })} />
                  </div>
                </div>
              </div>

              {error && <p className="text-sm text-red-600">{error}</p>}
              <div className="flex gap-3">
                <Button variant="outline" className="flex-1" onClick={() => setForm(null)}>Cancel</Button>
                <Button className="flex-1" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save combo"}</Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

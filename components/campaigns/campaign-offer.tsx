"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Tag, Sparkles, Search, Check } from "lucide-react";

export interface OfferMenuItem {
  id: string;
  name: string;
  price: number;
  category: string | null;
}

export interface CampaignOfferValue {
  enabled: boolean;
  type: "percent" | "fixed";
  value: string;            // as typed
  wholeMenu: boolean;
  itemIds: string[];
}

export const EMPTY_OFFER: CampaignOfferValue = { enabled: false, type: "percent", value: "", wholeMenu: false, itemIds: [] };

const STOP = new Set([
  "the","and","for","off","all","our","your","you","this","that","with","get","got","any","every","now","today",
  "tomorrow","weekend","week","only","just","come","back","miss","from","free","save","deal","deals","special",
  "specials","offer","offers","discount","enjoy","try","new","plus","when","order","orders","menu","dish","dishes",
  "meal","meals","food","until","till","valid","show","message","table","friday","saturday","sunday","monday",
  "tuesday","wednesday","thursday","lunch","dinner","breakfast","price","prices","percent","kwacha","shillings",
]);

const singular = (w: string) => (w.length > 4 && w.endsWith("es") ? w.slice(0, -2) : w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w);

// "20% off" → percent 20 · "K20 off" / "ZMW 20 off" / "UGX 5,000 off" → fixed
export function detectDiscount(text: string): { type: "percent" | "fixed"; value: number } | null {
  const pct = text.match(/(\d{1,2}(?:\.\d+)?)\s*%/);
  if (pct) return { type: "percent", value: Number(pct[1]) };
  const fixed = text.match(/(?:\bK|ZMW|UGX|USh|Ush|Shs?)\s?([\d,]+(?:\.\d+)?)\s*off/i) ?? text.match(/([\d,]+(?:\.\d+)?)\s*(?:kwacha|shillings|ugx|zmw)\s*off/i);
  if (fixed) return { type: "fixed", value: Number(fixed[1].replace(/,/g, "")) };
  return null;
}

// Dishes whose name or category matches a word in the message ("chicken" → Grilled Chicken, Chicken Wings…)
export function detectItems(text: string, items: OfferMenuItem[]): { ids: string[]; words: string[]; wholeMenu: boolean } {
  const lower = text.toLowerCase();
  const wholeMenu = /\b(everything|whole menu|entire menu|all (items|dishes|meals|food)|any (item|dish|meal))\b/.test(lower);
  const words = Array.from(new Set((lower.match(/[a-z]{3,}/g) ?? []).map(singular))).filter((w) => !STOP.has(w));
  const hits = new Set<string>();
  const matched = new Set<string>();
  for (const it of items) {
    const hay = `${it.name} ${it.category ?? ""}`.toLowerCase().split(/[^a-z]+/).map(singular);
    for (const w of words) if (hay.includes(w)) { hits.add(it.id); matched.add(w); }
  }
  return { ids: Array.from(hits), words: Array.from(matched), wholeMenu };
}

export function discounted(price: number, type: "percent" | "fixed", value: number) {
  const v = type === "percent" ? price * (1 - value / 100) : price - value;
  return Math.max(0, Math.round(v * 100) / 100);
}

interface Props {
  message: string;
  items: OfferMenuItem[];
  currency: string;
  value: CampaignOfferValue;
  onChange: (v: CampaignOfferValue) => void;
}

export function CampaignOffer({ message, items, currency, value, onChange }: Props) {
  const [query, setQuery] = useState("");
  const [touched, setTouched] = useState(false); // once the owner edits, stop auto-filling
  const autoRef = useRef<string>("");

  const detection = useMemo(() => detectItems(message, items), [message, items]);

  // Auto-fill from the message as it's typed (until the owner changes something by hand)
  useEffect(() => {
    if (touched || items.length === 0) return;
    const d = detectDiscount(message);
    const key = JSON.stringify([d, detection.ids, detection.wholeMenu]);
    if (key === autoRef.current) return;
    autoRef.current = key;
    if (!d && detection.ids.length === 0 && !detection.wholeMenu) return;
    onChange({
      enabled: !!d || value.enabled,
      type: d?.type ?? value.type,
      value: d ? String(d.value) : value.value,
      wholeMenu: detection.wholeMenu || (detection.ids.length === 0 && !!d && value.itemIds.length === 0 ? value.wholeMenu : false),
      itemIds: detection.wholeMenu ? [] : detection.ids.length ? detection.ids : value.itemIds,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message, detection, items.length, touched]);

  const edit = (patch: Partial<CampaignOfferValue>) => { setTouched(true); onChange({ ...value, ...patch }); };
  const toggleItem = (id: string) =>
    edit({ wholeMenu: false, itemIds: value.itemIds.includes(id) ? value.itemIds.filter((x) => x !== id) : [...value.itemIds, id] });

  const num = Number(value.value) || 0;
  const selected = value.wholeMenu ? items : items.filter((i) => value.itemIds.includes(i.id));
  const filtered = items.filter((i) => `${i.name} ${i.category ?? ""}`.toLowerCase().includes(query.toLowerCase()));
  const invalid =
    value.enabled && (num <= 0 || (value.type === "percent" && num > 90) || (!value.wholeMenu && value.itemIds.length === 0));

  if (items.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-4 text-sm text-slate-500">
        <div className="flex items-center gap-2 font-medium text-slate-700"><Tag className="w-4 h-4" /> Menu offer</div>
        Add dishes in <b>Menu</b> to attach a discount that customers can use when they order.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <label className="flex items-start gap-3 cursor-pointer">
        <input
          type="checkbox"
          checked={value.enabled}
          onChange={(e) => edit({ enabled: e.target.checked })}
          className="mt-1 w-4 h-4 accent-[hsl(var(--primary))]"
        />
        <span>
          <span className="flex items-center gap-2 font-medium text-slate-800"><Tag className="w-4 h-4 text-primary" /> Add a menu offer</span>
          <span className="block text-xs text-slate-500">
            The discount appears on the menu and at checkout — only for customers who received this campaign, until it ends.
          </span>
        </span>
      </label>

      {value.enabled && (
        <div className="space-y-4 rounded-lg border bg-slate-50/60 p-4">
          {(detection.words.length > 0 || detection.wholeMenu) && !touched && (
            <div className="flex items-start gap-2 text-xs text-primary bg-primary/5 rounded-md px-3 py-2">
              <Sparkles className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              {detection.wholeMenu
                ? <span>Your message mentions the whole menu, so we&apos;ve applied the offer to every dish.</span>
                : <span>Matched <b>{detection.words.join(", ")}</b> in your message and selected {detection.ids.length} dish{detection.ids.length === 1 ? "" : "es"}. Adjust below.</span>}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Discount</Label>
              <div className="flex rounded-md border bg-white overflow-hidden">
                {(["percent", "fixed"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => edit({ type: t })}
                    className={`flex-1 py-2 text-sm font-medium ${value.type === t ? "bg-primary text-white" : "text-slate-600 hover:bg-slate-50"}`}
                  >
                    {t === "percent" ? "% off" : `${currency} off`}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="offer-value">{value.type === "percent" ? "Percent" : `Amount (${currency})`}</Label>
              <Input
                id="offer-value"
                type="number"
                min="0"
                max={value.type === "percent" ? 90 : undefined}
                inputMode="decimal"
                value={value.value}
                onChange={(e) => edit({ value: e.target.value })}
                placeholder={value.type === "percent" ? "e.g. 20" : "e.g. 25"}
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Dishes</Label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={value.wholeMenu}
                  onChange={(e) => edit({ wholeMenu: e.target.checked, itemIds: e.target.checked ? [] : value.itemIds })}
                  className="w-3.5 h-3.5 accent-[hsl(var(--primary))]"
                />
                Whole menu
              </label>
            </div>

            {!value.wholeMenu && (
              <>
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search dishes or categories" className="pl-9 bg-white" aria-label="Search dishes" />
                </div>
                <div className="max-h-56 overflow-y-auto rounded-md border bg-white divide-y">
                  {filtered.map((it) => {
                    const on = value.itemIds.includes(it.id);
                    return (
                      <button
                        type="button"
                        key={it.id}
                        onClick={() => toggleItem(it.id)}
                        className={`w-full flex items-center gap-3 px-3 py-2 text-left text-sm ${on ? "bg-primary/5" : "hover:bg-slate-50"}`}
                        aria-pressed={on}
                      >
                        <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${on ? "bg-primary border-primary" : "border-slate-300"}`}>
                          {on && <Check className="w-3 h-3 text-white" />}
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="block truncate text-slate-800">{it.name}</span>
                          {it.category && <span className="block text-[11px] text-slate-500">{it.category}</span>}
                        </span>
                        <span className="text-xs text-slate-500 shrink-0">{currency} {it.price.toFixed(2)}</span>
                      </button>
                    );
                  })}
                  {filtered.length === 0 && <div className="px-3 py-4 text-xs text-slate-500 text-center">No dishes match &quot;{query}&quot;</div>}
                </div>
                <p className="text-xs text-slate-500">{value.itemIds.length} dish{value.itemIds.length === 1 ? "" : "es"} selected</p>
              </>
            )}
          </div>

          {num > 0 && selected.length > 0 && (
            <div className="rounded-md bg-white border p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-2">Customers will see</div>
              <div className="space-y-1">
                {selected.slice(0, 4).map((it) => (
                  <div key={it.id} className="flex justify-between text-sm">
                    <span className="truncate text-slate-700 pr-2">{it.name}</span>
                    <span className="shrink-0">
                      <span className="text-slate-400 line-through mr-2">{currency} {it.price.toFixed(2)}</span>
                      <span className="font-semibold text-green-700">{currency} {discounted(it.price, value.type, num).toFixed(2)}</span>
                    </span>
                  </div>
                ))}
                {selected.length > 4 && <div className="text-xs text-slate-500">+ {selected.length - 4} more</div>}
              </div>
            </div>
          )}

          {invalid && (
            <p className="text-xs text-red-600">
              {num <= 0 ? "Enter a discount above 0." : value.type === "percent" && num > 90 ? "Percent discounts can be at most 90%." : "Select at least one dish, or tick Whole menu."}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function offerIsValid(v: CampaignOfferValue): boolean {
  if (!v.enabled) return true;
  const n = Number(v.value) || 0;
  return n > 0 && !(v.type === "percent" && n > 90) && (v.wholeMenu || v.itemIds.length > 0);
}

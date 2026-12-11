"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { Bell, BellOff, KeyRound, LogOut, RefreshCw } from "lucide-react";
import { SetPinForm } from "./staff-set-pin";

type Method = "cash" | "mtn" | "airtel" | "card" | "other";
const METHODS: { id: Method; label: string }[] = [
  { id: "cash", label: "Cash" }, { id: "mtn", label: "MTN MoMo" }, { id: "airtel", label: "Airtel Money" },
  { id: "card", label: "Card" }, { id: "other", label: "Other" },
];
const methodLabel = (m: string | null | undefined) => METHODS.find((x) => x.id === m)?.label ?? (m === "unrecorded" ? "Not recorded" : m ?? "");
const QUICK_REASONS = ["Customer left", "Out of stock", "Duplicate order", "Wrong order"];

interface StaffOrder {
  id: string; customer: string; table: string; status: "pending" | "confirmed" | "completed" | "cancelled";
  total: number; notes: string | null; created_at: string; payment_method: Method | null; cancel_reason: string | null;
  offer: string | null; items: { name: string; qty: number; subtotal: number }[];
  servedById: string | null; servedBy: string | null;
  history: { actor: string; action: string; note: string | null; created_at: string }[];
}

interface Props { slug: string; restaurantName: string; staffName: string; role: "staff" | "manager"; currency: string }

// Short "ding" with Web Audio, so no sound file is needed
function ding() {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    [0, 0.18].forEach((t) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.25, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.15);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.16);
    });
    navigator.vibrate?.(200);
  } catch {}
}

export function StaffPortal({ slug, restaurantName, staffName, role, currency }: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<"orders" | "menu" | "today">("orders");
  const [changingPin, setChangingPin] = useState(false);

  const signOut = async () => {
    await fetch("/api/staff/logout", { method: "POST" });
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between sticky top-0 z-20">
        <div>
          <p className="font-bold leading-tight">{restaurantName}</p>
          <p className="text-xs text-slate-300">{staffName} · {role === "manager" ? "Manager" : "Staff"}</p>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={() => setChangingPin(!changingPin)} className="text-xs flex items-center gap-1 text-slate-300 hover:text-white"><KeyRound className="w-4 h-4" /> PIN</button>
          <button onClick={signOut} className="text-xs flex items-center gap-1 text-slate-300 hover:text-white"><LogOut className="w-4 h-4" /> Sign out</button>
        </div>
      </header>
      <nav className="bg-white border-b flex sticky top-[52px] z-10">
        {([["orders", "Orders"], ["menu", "Menu & offers"], ...(role === "manager" ? [["today", "Today"]] : [])] as [typeof tab, string][]).map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)}
            className={`flex-1 py-3 text-sm font-semibold border-b-2 ${tab === id ? "border-orange-500 text-orange-600" : "border-transparent text-slate-500"}`}>
            {label}
          </button>
        ))}
      </nav>
      <main className="p-3 md:p-6 max-w-5xl mx-auto">
        {changingPin && (
          <div className="bg-white border rounded-xl p-4 mb-4 max-w-sm">
            <p className="text-sm font-semibold mb-3">Change your PIN</p>
            <SetPinForm firstTime={false} onDone={() => setChangingPin(false)} />
          </div>
        )}
        {tab === "orders" && <OrdersBoard currency={currency} onSignedOut={() => router.refresh()} />}
        {tab === "menu" && <MenuPanel currency={currency} isManager={role === "manager"} />}
        {tab === "today" && role === "manager" && <TodayPanel currency={currency} />}
      </main>
    </div>
  );
}

/* ───────────── Orders ───────────── */

function OrdersBoard({ currency, onSignedOut }: { currency: string; onSignedOut: () => void }) {
  const [orders, setOrders] = useState<StaffOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [sound, setSound] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [me, setMe] = useState<{ id: string; isManager: boolean; team: { id: string; name: string }[] }>({ id: "", isManager: false, team: [] });
  const seen = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/staff/orders", { cache: "no-store" });
    if (res.status === 401) { onSignedOut(); return; }
    const data = await res.json().catch(() => ({ orders: [] }));
    if (!res.ok) { setLoadError(data.error ?? "Could not load orders."); setLoading(false); return; }
    setLoadError("");
    setMe({ id: data.me, isManager: !!data.isManager, team: data.team ?? [] });
    const list: StaffOrder[] = data.orders ?? [];
    const pendingIds = list.filter((o) => o.status === "pending").map((o) => o.id);
    if (seen.current && pendingIds.some((id) => !seen.current!.has(id)) && sound) ding();
    const next = new Set<string>(seen.current ?? new Set<string>());
    pendingIds.forEach((id) => next.add(id));
    seen.current = next;
    setOrders(list);
    setLoading(false);
  }, [sound, onSignedOut]);

  useEffect(() => { load(); const t = setInterval(load, 8000); return () => clearInterval(t); }, [load]);

  const pending = orders.filter((o) => o.status === "pending");
  const confirmed = orders.filter((o) => o.status === "confirmed");
  // Tables I'm serving (anything confirmed by the owner, with no server, counts as anyone's)
  const mine = confirmed.filter((o) => o.servedById === me.id || !o.servedById);
  const others = confirmed.filter((o) => o.servedById && o.servedById !== me.id);
  const done = orders.filter((o) => o.status === "completed" || o.status === "cancelled");

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button onClick={() => { setSound(!sound); if (!sound) ding(); }}
          className={`text-xs font-semibold px-3 py-2 rounded-lg flex items-center gap-1.5 ${sound ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-800"}`}>
          {sound ? <><Bell className="w-4 h-4" /> Sound on for new orders</> : <><BellOff className="w-4 h-4" /> Tap to turn on sound</>}
        </button>
        <button onClick={load} className="text-xs text-slate-500 flex items-center gap-1"><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
      </div>

      {loadError && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">{loadError} Retrying automatically…</p>}
      {loading ? <p className="text-sm text-slate-500 p-6 text-center">Loading orders…</p> : (
        <>
          <Section title="New orders" count={pending.length} tone="yellow">
            {pending.length === 0 ? <Empty text="No new orders." /> : pending.map((o) => <OrderCard key={o.id} order={o} currency={currency} onDone={load} me={me} />)}
          </Section>
          <Section title="My tables" count={mine.length} tone="blue">
            {mine.length === 0 ? <Empty text="You're not serving any tables right now." /> : mine.map((o) => <OrderCard key={o.id} order={o} currency={currency} onDone={load} me={me} />)}
          </Section>
          <Section title={me.isManager ? "Other staff's tables (you can act on these as manager)" : "Other staff's tables"} count={others.length} tone="blue">
            {others.length === 0 ? <Empty text="No other tables in progress." /> : others.map((o) => <OrderCard key={o.id} order={o} currency={currency} onDone={load} me={me} />)}
          </Section>
          <button onClick={() => setShowDone(!showDone)} className="text-sm font-semibold text-slate-600">
            {showDone ? "▾" : "▸"} Finished today ({done.length})
          </button>
          {showDone && <div className="space-y-3">{done.map((o) => <OrderCard key={o.id} order={o} currency={currency} onDone={load} me={me} />)}</div>}
        </>
      )}
    </div>
  );
}

function Section({ title, count, tone, children }: { title: string; count: number; tone: "yellow" | "blue"; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-sm font-bold text-slate-700 mb-2 flex items-center gap-2">
        {title}
        <span className={`text-xs rounded-full px-2 py-0.5 ${tone === "yellow" ? "bg-yellow-100 text-yellow-800" : "bg-blue-100 text-blue-800"}`}>{count}</span>
      </h2>
      <div className="grid md:grid-cols-2 gap-3">{children}</div>
    </section>
  );
}
const Empty = ({ text }: { text: string }) => <p className="text-sm text-slate-400 bg-white rounded-xl border p-4">{text}</p>;

function OrderCard({ order: o, currency, onDone, me }: { order: StaffOrder; currency: string; onDone: () => void; me: { id: string; isManager: boolean; team: { id: string; name: string }[] } }) {
  const [mode, setMode] = useState<null | "pay" | "cancel" | "reassign">(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const open = o.status === "pending" || o.status === "confirmed";
  // Someone else's table: staff can only look; managers can still act
  const othersTable = o.status === "confirmed" && !!o.servedById && o.servedById !== me.id;
  const canAct = open && (!othersTable || me.isManager);

  const act = async (action: "confirm" | "complete" | "cancel" | "reassign", extra: Record<string, string> = {}) => {
    setBusy(true); setError("");
    const res = await fetch(`/api/staff/orders/${o.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...extra }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setError(data.error ?? "Something went wrong."); return; }
    setMode(null); setReason(""); onDone();
  };

  return (
    <div className={`bg-white rounded-xl border p-4 ${o.status === "pending" ? "border-yellow-300 border-2" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-bold text-lg leading-tight">Table {o.table}</p>
          <p className="text-xs text-slate-500">{o.customer} · {formatDistanceToNow(new Date(o.created_at), { addSuffix: true })}</p>
          {o.servedBy && <p className={`text-xs font-semibold mt-0.5 ${o.servedById === me.id ? "text-blue-700" : "text-slate-600"}`}>{o.servedById === me.id ? "You're serving this table" : `Served by ${o.servedBy}`}</p>}
        </div>
        <div className="text-right">
          <p className="font-bold text-orange-600">{currency} {o.total.toFixed(2)}</p>
          {o.status === "completed" && <p className="text-xs text-green-700 font-medium">Paid · {methodLabel(o.payment_method)}</p>}
          {o.status === "cancelled" && <p className="text-xs text-slate-500 font-medium">Cancelled</p>}
        </div>
      </div>
      <ul className="mt-3 text-sm space-y-0.5">
        {o.items.map((i, k) => <li key={k} className="flex justify-between"><span><b>{i.qty}×</b> {i.name}</span><span className="text-slate-500">{i.subtotal.toFixed(2)}</span></li>)}
      </ul>
      {o.offer && <p className="mt-2 text-xs bg-orange-50 text-orange-800 rounded px-2 py-1">🎁 Offer applied: {o.offer}</p>}
      {o.notes && <p className="mt-2 text-xs italic text-slate-600">Note: {o.notes}</p>}
      {o.cancel_reason && <p className="mt-2 text-xs text-slate-600">Reason: {o.cancel_reason}</p>}
      {o.history.length > 0 && (
        <p className="mt-2 text-[11px] text-slate-400">
          {o.history.map((h) => `${h.action} by ${h.actor}`).join(" · ")}
        </p>
      )}

      {open && !canAct && (
        <p className="mt-3 text-xs text-slate-500 bg-slate-50 rounded-lg px-3 py-2">{o.servedBy} is serving this table. Only they or a manager can finish it.</p>
      )}
      {canAct && mode === null && (
        <div className="mt-3 flex gap-2 flex-wrap">
          {o.status === "pending" && <button disabled={busy} onClick={() => act("confirm")} className="flex-1 bg-blue-600 text-white text-sm font-semibold rounded-lg py-2.5 disabled:opacity-50">Confirm</button>}
          <button disabled={busy} onClick={() => setMode("pay")} className="flex-1 bg-green-600 text-white text-sm font-semibold rounded-lg py-2.5 disabled:opacity-50">Paid &amp; done</button>
          <button disabled={busy} onClick={() => setMode("cancel")} className="px-3 border border-red-200 text-red-600 text-sm font-semibold rounded-lg">Cancel</button>
          {me.isManager && (
            <button disabled={busy} onClick={() => setMode("reassign")} className="w-full mt-1 border border-blue-200 bg-blue-50 text-blue-700 text-sm font-semibold rounded-lg py-2">
              👤 {o.status === "pending" ? "Assign to…" : "Hand over to…"}
            </button>
          )}
        </div>
      )}
      {mode === "reassign" && (
        <div className="mt-3">
          <p className="text-xs font-semibold text-slate-600 mb-1.5">{o.status === "pending" ? "Who should serve this table?" : "Who should serve this table now?"}</p>
          <div className="flex flex-wrap gap-2">
            {me.team.filter((t) => t.id !== o.servedById).map((t) => (
              <button key={t.id} disabled={busy} onClick={() => act("reassign", { target: t.id })} className="text-sm border border-blue-200 rounded-lg px-4 py-2 disabled:opacity-50">
                {t.name}{t.id === me.id ? " (me)" : ""}
              </button>
            ))}
            {me.team.filter((t) => t.id !== o.servedById).length === 0 && <p className="text-xs text-slate-500">No other active staff to assign to.</p>}
          </div>
          <button onClick={() => setMode(null)} className="mt-2 text-xs text-slate-500">Back</button>
        </div>
      )}
      {mode === "pay" && (
        <div className="mt-3">
          <p className="text-xs font-semibold text-slate-600 mb-1.5">How did they pay?</p>
          <div className="grid grid-cols-3 gap-2">
            {METHODS.map((m) => <button key={m.id} disabled={busy} onClick={() => act("complete", { method: m.id })} className="bg-green-50 border border-green-200 text-green-800 text-xs font-semibold rounded-lg py-2.5 disabled:opacity-50">{m.label}</button>)}
          </div>
          <button onClick={() => setMode(null)} className="mt-2 text-xs text-slate-500">Back</button>
        </div>
      )}
      {mode === "cancel" && (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_REASONS.map((r) => <button key={r} onClick={() => setReason(r)} className={`text-xs rounded-full px-2.5 py-1 border ${reason === r ? "bg-red-50 border-red-300 text-red-700" : "border-slate-200 text-slate-600"}`}>{r}</button>)}
          </div>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for cancelling" className="w-full border rounded-lg px-3 py-2 text-sm" />
          <div className="flex gap-2">
            <button disabled={busy || reason.trim().length < 3} onClick={() => act("cancel", { reason })} className="flex-1 bg-red-600 text-white text-sm font-semibold rounded-lg py-2 disabled:opacity-50">Cancel order</button>
            <button onClick={() => { setMode(null); setReason(""); }} className="px-3 text-sm text-slate-500">Back</button>
          </div>
        </div>
      )}
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}

/* ───────────── Menu & offers ───────────── */

interface MenuData {
  today: string;
  items: { id: string; name: string; price: number; description: string | null; category: string; categoryOrder: number; available: boolean; soldOutToday: boolean }[];
  offers: { id: string; title: string; amount: string; who: string; kind: string; when: string | null; until: string | null; dishes: string[] | null; onePerCustomer: boolean }[];
  combos: { id: string; name: string; price: number; normalPrice: number; items: string[]; time: string | null }[];
}

function MenuPanel({ currency, isManager }: { currency: string; isManager: boolean }) {
  const [data, setData] = useState<MenuData | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/staff/menu", { cache: "no-store" });
    if (res.ok) setData(await res.json());
  }, []);
  useEffect(() => { load(); }, [load]);

  const update = async (id: string, body: Record<string, unknown>) => {
    setError("");
    const res = await fetch(`/api/staff/menu/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) setError(d.error ?? "Could not update.");
    load();
  };

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const m = new Map<string, MenuData["items"]>();
    for (const i of (data?.items ?? []).filter((i) => !q || i.name.toLowerCase().includes(q)).sort((a, b) => a.categoryOrder - b.categoryOrder)) {
      m.set(i.category, [...(m.get(i.category) ?? []), i]);
    }
    return Array.from(m.entries());
  }, [data, query]);

  if (!data) return <p className="text-sm text-slate-500 p-6 text-center">Loading menu…</p>;

  return (
    <div className="space-y-5">
      <section>
        <h2 className="text-sm font-bold text-slate-700 mb-2">Offers live right now</h2>
        {data.offers.length === 0 && data.combos.length === 0 ? <Empty text="No offers running right now." /> : (
          <div className="grid md:grid-cols-2 gap-2">
            {data.offers.map((o) => (
              <div key={o.id} className="bg-white border rounded-xl p-3">
                <p className="text-sm font-semibold">{o.title} <span className="text-orange-600">· {o.amount}</span></p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {o.who}{o.dishes ? ` · on ${o.dishes.join(", ")}` : " · whole menu"}{o.when ? ` · ${o.when}` : ""}{o.onePerCustomer ? " · one order per customer" : ""}
                  {o.until ? ` · until ${new Date(o.until).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}
                </p>
              </div>
            ))}
            {data.combos.map((c) => (
              <div key={c.id} className="bg-white border rounded-xl p-3">
                <p className="text-sm font-semibold">🍱 {c.name} <span className="text-orange-600">· {currency} {c.price.toFixed(2)}</span></p>
                <p className="text-xs text-slate-500 mt-0.5">{c.items.join(", ")}{c.time ? ` · ${c.time}` : ""} · normally {currency} {c.normalPrice.toFixed(2)}</p>
              </div>
            ))}
          </div>
        )}
        <p className="text-[11px] text-slate-400 mt-1.5">Prices on the customer&apos;s menu already include the offers they qualify for.</p>
      </section>

      <section>
        <div className="flex items-center justify-between gap-2 mb-2">
          <h2 className="text-sm font-bold text-slate-700">Menu</h2>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search dishes…" className="border rounded-lg px-3 py-1.5 text-sm w-44" />
        </div>
        {error && <p className="text-xs text-red-600 mb-2">{error}</p>}
        <div className="space-y-4">
          {groups.map(([cat, items]) => (
            <div key={cat}>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1">{cat}</p>
              <div className="bg-white border rounded-xl divide-y">
                {items.map((i) => <DishRow key={i.id} dish={i} currency={currency} isManager={isManager} onUpdate={update} />)}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function DishRow({ dish: d, currency, isManager, onUpdate }: { dish: MenuData["items"][number]; currency: string; isManager: boolean; onUpdate: (id: string, body: Record<string, unknown>) => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(d.name);
  const [price, setPrice] = useState(String(d.price));
  return (
    <div className={`p-3 ${!d.available ? "opacity-50" : ""}`}>
      {editing ? (
        <div className="flex flex-wrap gap-2 items-center">
          <input value={name} onChange={(e) => setName(e.target.value)} className="border rounded px-2 py-1 text-sm flex-1 min-w-[140px]" />
          <input value={price} onChange={(e) => setPrice(e.target.value)} type="number" min={0} step="0.01" className="border rounded px-2 py-1 text-sm w-24" />
          <button onClick={() => { onUpdate(d.id, { name, price: Number(price) }); setEditing(false); }} className="text-xs bg-slate-900 text-white rounded px-3 py-1.5">Save</button>
          <button onClick={() => setEditing(false)} className="text-xs text-slate-500">Cancel</button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">{d.name} {d.soldOutToday && <span className="text-[10px] font-bold text-red-600 bg-red-50 rounded px-1.5 py-0.5 ml-1">SOLD OUT TODAY</span>}{!d.available && <span className="text-[10px] font-bold text-slate-500 bg-slate-100 rounded px-1.5 py-0.5 ml-1">OFF MENU</span>}</p>
            <p className="text-xs text-slate-500">{currency} {d.price.toFixed(2)}</p>
          </div>
          <div className="flex gap-1.5 flex-shrink-0">
            {d.available && (
              <button onClick={() => onUpdate(d.id, { soldOutToday: !d.soldOutToday })}
                className={`text-xs font-semibold rounded-lg px-2.5 py-1.5 border ${d.soldOutToday ? "bg-green-50 border-green-200 text-green-700" : "border-red-200 text-red-600"}`}>
                {d.soldOutToday ? "Back in stock" : "Sold out"}
              </button>
            )}
            {isManager && <>
              <button onClick={() => setEditing(true)} className="text-xs border rounded-lg px-2.5 py-1.5">Edit</button>
              <button onClick={() => onUpdate(d.id, { available: !d.available })} className="text-xs border rounded-lg px-2.5 py-1.5">{d.available ? "Hide" : "Show"}</button>
            </>}
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────────── Today (managers) ───────────── */

interface DaySummary {
  day: string; orders: number; open: number; completed: number; revenue: number;
  by_method: Record<string, number>; cancelled: { table: string; amount: number; reason: string | null; by: string | null; at: string }[];
  by_staff?: { name: string; confirmed: number; completed: number; cancelled: number; collected: number; by_method: Record<string, number> }[];
}

export function CashUp({ s, currency }: { s: DaySummary; currency: string }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {[["Orders today", s.orders], ["Still open", s.open], ["Paid & done", s.completed], [`Takings (${currency})`, Number(s.revenue).toFixed(2)]].map(([l, v]) => (
          <div key={String(l)} className="bg-white border rounded-xl p-3"><p className="text-xs text-slate-500">{l}</p><p className="text-xl font-bold mt-0.5">{v}</p></div>
        ))}
      </div>
      <div className="bg-white border rounded-xl p-4">
        <p className="text-sm font-semibold mb-2">Cash-up by payment method</p>
        {Object.keys(s.by_method).length === 0 ? <p className="text-xs text-slate-500">No paid orders yet today.</p> : (
          <div className="space-y-1">
            {Object.entries(s.by_method).map(([m, t]) => (
              <div key={m} className="flex justify-between text-sm"><span>{methodLabel(m)}</span><span className="font-semibold">{currency} {Number(t).toFixed(2)}</span></div>
            ))}
          </div>
        )}
        <p className="text-[11px] text-slate-400 mt-2">Count the cash drawer and compare it with the Cash line.</p>
      </div>
      <div className="bg-white border rounded-xl p-4">
        <p className="text-sm font-semibold mb-2">By staff member</p>
        {(s.by_staff ?? []).length === 0 ? <p className="text-xs text-slate-500">No staff activity yet today.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-xs text-slate-500 text-left"><th className="py-1 pr-3">Name</th><th className="pr-3">Confirmed</th><th className="pr-3">Paid &amp; done</th><th className="pr-3">Cancelled</th><th className="pr-3">Collected</th></tr></thead>
              <tbody className="divide-y">
                {(s.by_staff ?? []).map((p) => (
                  <tr key={p.name}>
                    <td className="py-1.5 pr-3 font-medium">{p.name}</td>
                    <td className="pr-3">{p.confirmed}</td>
                    <td className="pr-3">{p.completed}</td>
                    <td className={`pr-3 ${p.cancelled > 0 ? "text-red-600 font-semibold" : ""}`}>{p.cancelled}</td>
                    <td className="pr-3">
                      <span className="font-semibold">{currency} {Number(p.collected).toFixed(2)}</span>
                      {Object.keys(p.by_method).length > 0 && (
                        <span className="block text-[11px] text-slate-500">{Object.entries(p.by_method).map(([m, t]) => `${methodLabel(m)} ${Number(t).toFixed(2)}`).join(" · ")}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-[11px] text-slate-400 mt-2">&quot;Collected&quot; is what each person marked as paid — ask them to hand over that cash and confirm the mobile money matches.</p>
      </div>
      <div className="bg-white border rounded-xl p-4">
        <p className="text-sm font-semibold mb-2">Cancelled today ({s.cancelled.length})</p>
        {s.cancelled.length === 0 ? <p className="text-xs text-slate-500">None.</p> : (
          <div className="divide-y">
            {s.cancelled.map((c, k) => (
              <div key={k} className="py-1.5 text-sm flex justify-between gap-2">
                <span>Table {c.table} · {c.reason ?? "no reason"} <span className="text-slate-400">· by {c.by ?? "unknown"}</span></span>
                <span className="text-slate-500">{currency} {Number(c.amount).toFixed(2)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function TodayPanel({ currency }: { currency: string }) {
  const [s, setS] = useState<DaySummary | null>(null);
  const load = useCallback(async () => {
    const res = await fetch("/api/staff/today", { cache: "no-store" });
    if (res.ok) setS(await res.json());
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);
  if (!s) return <p className="text-sm text-slate-500 p-6 text-center">Loading…</p>;
  return <CashUp s={s} currency={currency} />;
}

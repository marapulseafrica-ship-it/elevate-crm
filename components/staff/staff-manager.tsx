"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Copy, UserPlus, KeyRound } from "lucide-react";

export interface StaffRow {
  id: string; name: string; phone: string; role: "staff" | "manager"; is_active: boolean; must_change_pin?: boolean;
  locked_until: string | null; last_login_at: string | null; created_at: string;
}

const randomPin = () => String(Math.floor(1000 + Math.random() * 9000));

export function StaffManager({ rows, limit, portalUrl }: { rows: StaffRow[]; limit: number; portalUrl: string }) {
  const router = useRouter();
  const active = rows.filter((r) => r.is_active).length;
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", role: "staff", pin: randomPin() });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const call = async (url: string, method: string, body?: object, success?: string) => {
    setBusy(true); setMsg(null);
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setMsg({ ok: false, text: data.error ?? "Something went wrong." }); return false; }
    if (success) setMsg({ ok: true, text: success });
    router.refresh();
    return true;
  };

  const add = async () => {
    const ok = await call("/api/owner/staff", "POST", form, `${form.name} added. Their temporary PIN is ${form.pin} — give it to them privately. They'll choose their own PIN the first time they sign in.`);
    if (ok) { setForm({ name: "", phone: "", role: "staff", pin: randomPin() }); setAdding(false); }
  };

  const resetPin = async (r: StaffRow) => {
    const pin = randomPin();
    if (!confirm(`Give ${r.name} a new temporary PIN? Their current PIN stops working, they'll be signed out, and they'll choose a new private PIN when they sign in.`)) return;
    await call(`/api/owner/staff/${r.id}`, "PATCH", { pin }, `${r.name}'s temporary PIN is ${pin} — give it to them privately. They'll choose their own PIN when they sign in.`);
  };

  return (
    <div className="space-y-4 max-w-4xl">
      <Card className="p-5 bg-white">
        <h3 className="font-semibold">Staff portal</h3>
        <p className="text-sm text-slate-500 mt-1">
          Staff open this link on the counter tablet or their phone and sign in with their phone number and the temporary PIN you give them —
          then they choose their own private PIN, so only they can act under their name.
          They can see and handle orders, mark dishes sold out, and see today&apos;s offers — not your revenue, customers, campaigns or settings.
        </p>
        <div className="mt-3 flex items-center gap-2">
          <code className="text-xs bg-slate-100 rounded px-2 py-1.5 truncate">{portalUrl}</code>
          <button onClick={async () => { await navigator.clipboard.writeText(portalUrl); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
            className="text-xs flex items-center gap-1 border rounded px-2 py-1.5"><Copy className="w-3 h-3" />{copied ? "Copied" : "Copy"}</button>
        </div>
        <div className="mt-4 grid md:grid-cols-2 gap-3 text-xs text-slate-600">
          <div className="rounded-lg bg-slate-50 p-3"><b>Staff</b> can: see new orders (with a sound), confirm, mark paid &amp; done (choosing how the customer paid), cancel with a reason, mark dishes sold out for today, see live offers.</div>
          <div className="rounded-lg bg-slate-50 p-3"><b>Managers</b> can also: see today&apos;s takings and cash-up by payment method, see every cancellation and who did it, edit dish names and prices, and hide or show dishes.</div>
        </div>
      </Card>

      <Card className="bg-white overflow-hidden">
        <div className="p-5 border-b flex items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold">Your team</h3>
            <p className="text-xs text-slate-500">{active} of {limit} staff on your plan</p>
          </div>
          <Button size="sm" onClick={() => setAdding(!adding)} disabled={active >= limit && !adding}><UserPlus className="w-4 h-4 mr-1" /> Add staff</Button>
        </div>

        {adding && (
          <div className="p-5 border-b bg-slate-50 grid md:grid-cols-4 gap-3 items-end">
            <div className="space-y-1"><Label>Name</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Grace" /></div>
            <div className="space-y-1"><Label>Phone</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="07XX XXX XXX" /></div>
            <div className="space-y-1">
              <Label>Role</Label>
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="h-10 w-full rounded-md border px-2 text-sm bg-white">
                <option value="staff">Staff</option><option value="manager">Manager</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label>Temporary PIN</Label>
              <Input value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, "").slice(0, 4) })} inputMode="numeric" />
            </div>
            <div className="md:col-span-4 flex gap-2">
              <Button onClick={add} disabled={busy}>Add</Button>
              <Button variant="outline" onClick={() => setAdding(false)}>Cancel</Button>
            </div>
          </div>
        )}

        {msg && <p className={`px-5 py-3 text-sm ${msg.ok ? "text-green-700 bg-green-50" : "text-red-700 bg-red-50"}`}>{msg.text}</p>}

        {rows.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">No staff yet. Add your waiters, cashiers and managers so they can handle QR orders without seeing your business numbers.</p>
        ) : (
          <div className="divide-y">
            {rows.map((r) => {
              const locked = r.locked_until && new Date(r.locked_until) > new Date();
              return (
                <div key={r.id} className={`p-4 flex flex-col md:flex-row md:items-center gap-3 ${!r.is_active ? "opacity-60" : ""}`}>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold">{r.name} <span className="text-xs font-normal text-slate-500">· {r.phone}</span></p>
                    <p className="text-xs text-slate-500">
                      {r.is_active && r.must_change_pin ? "Waiting to choose their own PIN" : r.is_active ? (r.last_login_at ? `Last signed in ${new Date(r.last_login_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : "Hasn't signed in yet") : "Access switched off"}
                      {locked && <span className="text-red-600"> · locked after wrong PINs (reset PIN to unlock)</span>}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <select value={r.role} disabled={busy} onChange={(e) => call(`/api/owner/staff/${r.id}`, "PATCH", { role: e.target.value }, "Role updated.")}
                      className="h-8 rounded-md border px-2 text-xs bg-white">
                      <option value="staff">Staff</option><option value="manager">Manager</option>
                    </select>
                    <button disabled={busy} onClick={() => resetPin(r)} className="text-xs border rounded-md px-2.5 h-8 flex items-center gap-1"><KeyRound className="w-3 h-3" /> New PIN</button>
                    <button disabled={busy || (!r.is_active && active >= limit)} onClick={() => call(`/api/owner/staff/${r.id}`, "PATCH", { active: !r.is_active }, r.is_active ? `${r.name} can no longer sign in.` : `${r.name} can sign in again.`)}
                      className="text-xs border rounded-md px-2.5 h-8">{r.is_active ? "Switch off" : "Switch on"}</button>
                    <button disabled={busy} onClick={() => { if (confirm(`Remove ${r.name}? Their name stays on past orders.`)) call(`/api/owner/staff/${r.id}`, "DELETE", undefined, `${r.name} removed.`); }}
                      className="text-xs border border-red-200 text-red-600 rounded-md px-2.5 h-8">Remove</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { UserPlus, X, CheckCircle2, AlertCircle } from "lucide-react";

interface Props {
  phoneExample: string;      // e.g. "0772 123 456"
  disabled?: boolean;        // plan limit reached
}

const EMPTY = { name: "", phone: "", email: "", birthday: "", notes: "", optedInWhatsapp: true, optedInEmail: true, visitedToday: true };

export function AddCustomerButton({ phoneExample, disabled = false }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedName, setSavedName] = useState<string | null>(null);

  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value }));

  function close() {
    setOpen(false);
    setForm(EMPTY);
    setError(null);
    setSavedName(null);
  }

  async function submit(e: React.FormEvent, addAnother = false) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await fetch("/api/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setError(data?.error ?? "Could not save the customer.");
      return;
    }
    router.refresh();
    if (addAnother) {
      setSavedName(form.name);
      setForm(EMPTY);
    } else {
      close();
    }
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} disabled={disabled} title={disabled ? "Customer limit reached: upgrade in Billing" : undefined}>
        <UserPlus className="w-4 h-4 mr-2" />
        Add Customer
      </Button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="add-customer-title">
          <div className="absolute inset-0 bg-black/40" onClick={close} />
          <form
            onSubmit={(e) => submit(e)}
            className="relative w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-xl max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b sticky top-0 bg-white">
              <div className="flex items-center gap-2">
                <div className="bg-primary/10 p-2 rounded-lg"><UserPlus className="w-4 h-4 text-primary" /></div>
                <h2 id="add-customer-title" className="font-semibold">Add a customer</h2>
              </div>
              <button type="button" onClick={close} aria-label="Close" className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {savedName && (
                <div className="flex items-center gap-2 text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
                  <CheckCircle2 className="w-4 h-4" /> {savedName} added. Add the next one.
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="ac-name">Full name *</Label>
                <Input id="ac-name" value={form.name} onChange={set("name")} placeholder="e.g. Grace Nakato" required autoFocus />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ac-phone">WhatsApp number *</Label>
                <Input id="ac-phone" type="tel" inputMode="tel" value={form.phone} onChange={set("phone")} placeholder={`e.g. ${phoneExample}`} required />
                <p className="text-xs text-slate-500">A local number is fine; we add your country code automatically.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="ac-email">Email <span className="text-slate-400 font-normal">(optional)</span></Label>
                  <Input id="ac-email" type="email" value={form.email} onChange={set("email")} placeholder="name@email.com" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ac-bday">Birthday <span className="text-slate-400 font-normal">(optional)</span></Label>
                  <Input id="ac-bday" type="date" value={form.birthday} onChange={set("birthday")} />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ac-notes">Notes <span className="text-slate-400 font-normal">(optional)</span></Label>
                <textarea
                  id="ac-notes"
                  value={form.notes}
                  onChange={set("notes")}
                  rows={2}
                  placeholder="e.g. Prefers the window table, allergic to nuts"
                  className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>

              <div className="space-y-3 rounded-lg bg-slate-50 p-3">
                <label className="flex items-start gap-3 text-sm cursor-pointer">
                  <input type="checkbox" checked={form.visitedToday} onChange={set("visitedToday")} className="mt-0.5 w-4 h-4 accent-[hsl(var(--primary))]" />
                  <span><span className="font-medium text-slate-800">Visiting today</span><br /><span className="text-xs text-slate-500">Records today&apos;s visit so they start as a New customer. Untick to add them as Inactive.</span></span>
                </label>
                <label className="flex items-start gap-3 text-sm cursor-pointer">
                  <input type="checkbox" checked={form.optedInWhatsapp} onChange={set("optedInWhatsapp")} className="mt-0.5 w-4 h-4 accent-[hsl(var(--primary))]" />
                  <span><span className="font-medium text-slate-800">Customer agreed to receive WhatsApp offers</span><br /><span className="text-xs text-slate-500">Only tick this if they said yes. Customers who haven&apos;t agreed won&apos;t receive campaigns.</span></span>
                </label>
                {form.email.trim() && (
                  <label className="flex items-start gap-3 text-sm cursor-pointer">
                    <input type="checkbox" checked={form.optedInEmail} onChange={set("optedInEmail")} className="mt-0.5 w-4 h-4 accent-[hsl(var(--primary))]" />
                    <span><span className="font-medium text-slate-800">Customer agreed to receive email offers</span><br /><span className="text-xs text-slate-500">Every email has an unsubscribe link.</span></span>
                  </label>
                )}
              </div>

              {error && (
                <div className="flex items-start gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> {error}
                </div>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row gap-2 px-5 py-4 border-t sticky bottom-0 bg-white">
              <Button type="button" variant="outline" onClick={(e) => submit(e as any, true)} disabled={saving} className="sm:flex-1">
                Save &amp; add another
              </Button>
              <Button type="submit" disabled={saving} className="sm:flex-1">
                {saving ? "Saving…" : "Save customer"}
              </Button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

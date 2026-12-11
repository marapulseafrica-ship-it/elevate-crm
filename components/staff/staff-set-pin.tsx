"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const digits = (v: string) => v.replace(/\D/g, "").slice(0, 4);

/** First sign-in (no current PIN asked) or a voluntary change (current PIN required). */
export function SetPinForm({ firstTime, onDone }: { firstTime: boolean; onDone?: () => void }) {
  const router = useRouter();
  const [current, setCurrent] = useState("");
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(""); setBusy(true);
    const res = await fetch("/api/staff/pin", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ current: firstTime ? undefined : current, pin, confirm }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setError(data.error ?? "Could not change your PIN."); return; }
    onDone?.();
    router.refresh();
  };

  const pinInput = (id: string, label: string, v: string, set: (s: string) => void) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="password" inputMode="numeric" maxLength={4} value={v} onChange={(e) => set(digits(e.target.value))}
        required className="tracking-[0.5em] text-center text-lg" />
    </div>
  );

  return (
    <form onSubmit={submit} className="space-y-4">
      {!firstTime && pinInput("cur", "Current PIN", current, setCurrent)}
      {pinInput("new", "New 4-digit PIN", pin, setPin)}
      {pinInput("conf", "Type it again", confirm, setConfirm)}
      {error && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg p-3">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy || pin.length !== 4 || confirm.length !== 4}>{busy ? "Saving…" : "Save my PIN"}</Button>
    </form>
  );
}

export function FirstPinScreen({ restaurantName, staffName }: { restaurantName: string; staffName: string }) {
  return (
    <main className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white rounded-xl shadow-xl p-8">
        <h1 className="text-lg font-bold">Hi {staffName} 👋</h1>
        <p className="text-sm text-slate-500 mt-1 mb-5">
          Choose your own private 4-digit PIN for {restaurantName}. Don&apos;t share it — every order you confirm,
          complete or cancel is recorded under your name. The PIN you were given won&apos;t work after this.
        </p>
        <SetPinForm firstTime />
      </div>
    </main>
  );
}

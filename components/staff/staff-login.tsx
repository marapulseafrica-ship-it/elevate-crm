"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Store } from "lucide-react";

export function StaffLogin({ slug, restaurantName, logoUrl }: { slug: string; restaurantName: string; logoUrl: string | null }) {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    const res = await fetch("/api/staff/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, phone, pin }) });
    const data = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) { setError(data.error ?? "Could not sign in."); setPin(""); return; }
    router.refresh();
  };

  return (
    <main className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <Card className="w-full max-w-sm border-0 shadow-xl">
        <CardContent className="p-8">
          <div className="text-center mb-6">
            {logoUrl ? (
              <img src={logoUrl} alt={restaurantName} className="w-16 h-16 rounded-2xl object-cover mx-auto mb-3" />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-orange-50 flex items-center justify-center mx-auto mb-3"><Store className="w-7 h-7 text-orange-500" /></div>
            )}
            <h1 className="text-lg font-bold">{restaurantName}</h1>
            <p className="text-sm text-slate-500">Staff sign in</p>
          </div>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="phone">Your phone number</Label>
              <Input id="phone" type="tel" autoComplete="tel" placeholder="07XX XXX XXX" value={phone} onChange={(e) => setPhone(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pin">4-digit PIN</Label>
              <Input id="pin" type="password" inputMode="numeric" autoComplete="current-password" maxLength={4} pattern="\d{4}"
                value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} required className="tracking-[0.5em] text-center text-lg" />
            </div>
            {error && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg p-3">{error}</p>}
            <Button type="submit" className="w-full" disabled={loading}>{loading ? "Signing in…" : "Sign in"}</Button>
            <p className="text-xs text-center text-slate-400">Forgot your PIN? Ask the owner to reset it.</p>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}

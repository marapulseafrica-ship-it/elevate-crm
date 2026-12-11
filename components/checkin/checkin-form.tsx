"use client";

import { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CheckCircle2, QrCode, UtensilsCrossed } from "lucide-react";

interface Props {
  restaurantName: string;
  logoUrl: string | null;
  apiKey: string;
  slug: string;
  locationEnabled: boolean;
  invite?: { code: string; by: string; percent: number; scope: string } | null;
}

interface Invite {
  code: string;
  link: string;
  friendPercent: number;
  referrerPercent: number;
  friendScope?: string;
  referrerScope?: string;
  whatsappUrl: string;
}

interface CheckinResult {
  is_new: boolean;
  visit_number: number;
  segment?: string;
  pass: string;
  already?: boolean;
  optin?: { link: string; code: string } | null;
  invite?: Invite | null;
  invitedBy?: string | null;
  welcomePercent?: number | null;
  welcomeScope?: string | null;
}

const storageKey = (slug: string) => `elevate_checkin_${slug}`;

export function CheckinForm({ restaurantName, logoUrl, apiKey, slug, locationEnabled, invite = null }: Props) {
  const [name, setName]   = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [bMonth, setBMonth] = useState("");
  const [bDay, setBDay]     = useState("");
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState("");
  const [result, setResult]     = useState<CheckinResult | null>(null);
  const [submittedName, setSubmittedName] = useState("");

  // Pre-fill from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey(slug));
      if (saved) {
        const { name: n, phone: p, email: e } = JSON.parse(saved);
        if (n) setName(n);
        if (p) setPhone(p);
        if (e) setEmail(e);
      }
    } catch {}
  }, [slug]);

  const getLocation = (): Promise<{ lat: number; lng: number } | null> =>
    new Promise((resolve) => {
      if (!navigator.geolocation) { resolve(null); return; }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => resolve(null),
        { timeout: 8000 }
      );
    });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    let coords: { lat: number; lng: number } | null = null;

    if (locationEnabled) {
      coords = await getLocation();
      if (!coords) {
        setError("Location access is required to check in. Please allow location and try again.");
        setLoading(false);
        return;
      }
    }

    try {
      const res = await fetch("/api/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: apiKey,
          name,
          phone,
          email: email || undefined,
          birthday: bMonth && bDay ? `${bMonth}-${bDay}` : undefined,
          ref: invite?.code,
          lat: coords?.lat,
          lng: coords?.lng,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error ?? "Something went wrong. Please try again.");
      } else {
        // Save form data for next visit
        try {
          localStorage.setItem(storageKey(slug), JSON.stringify({ name, phone, email }));
        } catch {}
        // Save the signed menu pass so scanning again skips the form until it expires
        try {
          localStorage.setItem(`elevate_menu_session_${slug}`, JSON.stringify({
            pass: data.pass,
            expiresAt: data.pass_expires_at,
          }));
        } catch {}
        setSubmittedName(name);
        setResult({
          is_new: data.is_new, visit_number: data.visit_number, pass: data.pass, already: !!data.already_checked_in,
          optin: data.optin ?? null, invite: data.invite ?? null, invitedBy: data.invited_by ?? null, welcomePercent: data.welcome_percent ?? null, welcomeScope: data.welcome_scope ?? null,
        });
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  if (result) {
    const menuUrl = `/menu/${slug}?t=${encodeURIComponent(result.pass)}`;
    return (
      <Card className="w-full max-w-sm shadow-lg border-0">
        <CardContent className="p-8 text-center">
          <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="w-8 h-8 text-green-600" />
          </div>
          {result.already ? (
            <>
              <h2 className="text-xl font-bold text-slate-800 mb-2">You&apos;re checked in 👍</h2>
              <p className="text-slate-500 text-sm">
                You already checked in at <span className="font-semibold text-slate-700">{restaurantName}</span> today,
                {" "}{submittedName}. You can still view the menu and order.
              </p>
            </>
          ) : result.is_new ? (
            <>
              <h2 className="text-xl font-bold text-slate-800 mb-2">Welcome! 🎉</h2>
              <p className="text-slate-500 text-sm">
                Hi <span className="font-semibold text-slate-700">{submittedName}</span>, you're now registered at{" "}
                <span className="font-semibold text-slate-700">{restaurantName}</span>. See you next time!
              </p>
            </>
          ) : (
            <>
              <h2 className="text-xl font-bold text-slate-800 mb-2">Welcome back! 👋</h2>
              <p className="text-slate-500 text-sm">
                Great to see you again, <span className="font-semibold text-slate-700">{submittedName}</span>!{" "}
                Visit <span className="font-semibold text-primary">#{result.visit_number}</span> recorded at{" "}
                <span className="font-semibold text-slate-700">{restaurantName}</span>.
              </p>
            </>
          )}
          {result.optin && (
            <div className="mt-5 rounded-xl border border-green-200 bg-green-50 p-4 text-left">
              <p className="text-sm font-semibold text-green-900">Want offers from {restaurantName}?</p>
              <p className="text-xs text-green-800 mt-1">
                Tap below, then press <b>Send</b> in WhatsApp. You can reply STOP at any time.
              </p>
              <a
                href={result.optin.link}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 w-full flex items-center justify-center gap-2 bg-[#128C7E] hover:bg-[#0e6f64] text-white font-semibold py-3 rounded-xl transition-colors text-sm"
              >
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4a.5.5 0 0 0 0-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.9 11.9 0 0 0 4.5 4c1.7.7 2.4.8 3.2.7a2.8 2.8 0 0 0 1.8-1.3 2.3 2.3 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3z"/></svg>
                Get offers on WhatsApp
              </a>
            </div>
          )}
          {result.invitedBy && result.welcomePercent && (
            <div className="mt-5 rounded-xl border border-orange-200 bg-orange-50 p-4 text-left">
              <p className="text-sm font-semibold text-orange-900">🎁 {result.welcomePercent}% off{result.welcomeScope && result.welcomeScope !== "any dish" ? ` ${result.welcomeScope}` : ""} on your first order</p>
              <p className="text-xs text-orange-800 mt-1">A welcome gift because {result.invitedBy} invited you. It&apos;s already applied on the menu.</p>
            </div>
          )}
          {result.invite && <InviteCard invite={result.invite} restaurantName={restaurantName} />}
          <a
            href={menuUrl}
            className="mt-5 w-full flex items-center justify-center gap-2 bg-orange-500 hover:bg-orange-600 text-white font-semibold py-3 rounded-xl transition-colors text-sm"
          >
            <UtensilsCrossed className="w-4 h-4" />
            View Menu &amp; Order
          </a>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-sm shadow-lg border-0">
      <CardContent className="p-8">
        {/* Header */}
        <div className="text-center mb-8">
          {logoUrl ? (
            <div className="w-20 h-20 mx-auto mb-3 rounded-2xl overflow-hidden bg-slate-100 flex items-center justify-center">
              <img src={logoUrl} alt={restaurantName} className="object-cover w-full h-full" />
            </div>
          ) : (
            <div className="w-20 h-20 mx-auto mb-3 rounded-2xl bg-primary/10 flex items-center justify-center">
              <QrCode className="w-9 h-9 text-primary" />
            </div>
          )}
          <h1 className="text-xl font-bold text-slate-800">{restaurantName}</h1>
          <p className="text-sm text-slate-500 mt-1">Check in to earn loyalty rewards</p>
          {invite && (
            <div className="mt-4 rounded-xl bg-orange-50 border border-orange-200 px-3 py-2.5 text-sm text-orange-900">
              🎁 <b>{invite.by}</b> invited you — get <b>{invite.percent}% off</b>{invite.scope !== "any dish" ? <> {invite.scope}</> : null} on your first order.
            </div>
          )}
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="name">Full Name <span className="text-red-500">*</span></Label>
            <Input
              id="name"
              placeholder="Enter your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoComplete="name"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="phone">Phone Number <span className="text-red-500">*</span></Label>
            <Input
              id="phone"
              type="tel"
              placeholder="07XX XXX XXX"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
              autoComplete="tel"
            />
            <p className="text-xs text-slate-400">Your local number is fine, e.g. 07XX XXX XXX</p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="email">
              Email for offers <span className="text-slate-400 font-normal">(optional)</span>
            </Label>
            <Input
              id="email"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
            {email.trim() && (
              <p className="text-[11px] text-slate-500">You&apos;ll get offers by email. Unsubscribe anytime with one tap.</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label>
              Birthday <span className="text-slate-400 font-normal">(optional — for a birthday treat)</span>
            </Label>
            <div className="flex gap-2">
              <select aria-label="Birthday day" value={bDay} onChange={(e) => setBDay(e.target.value)}
                className="h-10 w-24 rounded-md border border-input bg-background px-2 text-sm">
                <option value="">Day</option>
                {Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, "0")).map((d) => <option key={d} value={d}>{Number(d)}</option>)}
              </select>
              <select aria-label="Birthday month" value={bMonth} onChange={(e) => setBMonth(e.target.value)}
                className="h-10 flex-1 rounded-md border border-input bg-background px-2 text-sm">
                <option value="">Month</option>
                {["January","February","March","April","May","June","July","August","September","October","November","December"].map((m, i) => (
                  <option key={m} value={String(i + 1).padStart(2, "0")}>{m}</option>
                ))}
              </select>
            </div>
          </div>

          {error && (
            <div className="text-sm text-red-600 bg-red-50 border border-red-100 p-3 rounded-lg">
              {error}
            </div>
          )}

          <Button type="submit" className="w-full mt-2" disabled={loading}>
            {loading ? "Checking in..." : "Check In"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function InviteCard({ invite, restaurantName }: { invite: Invite; restaurantName: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(invite.link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch {}
  };
  return (
    <div className="mt-5 rounded-xl border border-slate-200 bg-white p-4 text-left">
      <p className="text-sm font-semibold text-slate-800">Invite a friend to {restaurantName}</p>
      <p className="text-xs text-slate-500 mt-1">
        They get <b>{invite.friendPercent}% off{invite.friendScope && invite.friendScope !== "any dish" ? ` ${invite.friendScope}` : ""}</b> on their first order.
        When they come and their order is served, you get <b>{invite.referrerPercent}% off{invite.referrerScope && invite.referrerScope !== "any dish" ? ` ${invite.referrerScope}` : ""}</b> on your next one.
      </p>
      <a
        href={invite.whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 w-full flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#1ebe5a] text-white font-semibold py-2.5 rounded-xl transition-colors text-sm"
      >
        Share on WhatsApp
      </a>
      <button type="button" onClick={copy} className="mt-2 w-full text-xs text-slate-500 underline">
        {copied ? "Link copied ✓" : "Copy my invite link"}
      </button>
    </div>
  );
}

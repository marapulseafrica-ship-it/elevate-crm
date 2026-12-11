"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Mail, ChevronDown, ExternalLink, CheckCircle2 } from "lucide-react";

const STEPS = [
  {
    title: "Create a free Resend account",
    body: "Go to resend.com and sign up with your business email. Resend has a free plan to start; you pay Resend directly if you send more — ElevateAI never charges you for email.",
    link: "https://resend.com/signup",
  },
  {
    title: "Add your domain",
    body: "In Resend, open Domains → Add Domain and type your restaurant's website domain (e.g. mamaskitchen.co.zm). Emails can't be sent from Gmail or Yahoo addresses — you need your own domain.",
    link: "https://resend.com/domains",
  },
  {
    title: "Add the DNS records",
    body: "Resend shows a few records (TXT and MX). Copy each one into the DNS settings where you bought your domain (e.g. Namecheap, GoDaddy, ZICTA/.zm registrar, Cloudflare). Wait until Resend shows the domain as Verified — usually minutes, sometimes a few hours.",
  },
  {
    title: "Create an API key",
    body: "In Resend open API Keys → Create API Key. Name it “ElevateAI”, choose Sending access (or Full access), and copy the key — it starts with re_. You only see it once.",
    link: "https://resend.com/api-keys",
  },
  {
    title: "Paste it here and send a test",
    body: "Paste the key below, choose the address emails come from (e.g. offers@yourdomain.com), save, then tap Send test email. When it arrives, Email is ready in Campaigns.",
  },
];

export function EmailCampaignSettings({ restaurant }: { restaurant: any }) {
  const router = useRouter();
  const connected = !!(restaurant.key_last4 && restaurant.email_from_address);
  const [open, setOpen] = useState(!connected);
  const [apiKey, setApiKey] = useState("");
  const [fromName, setFromName] = useState(restaurant.email_from_name ?? restaurant.name ?? "");
  const [fromAddress, setFromAddress] = useState(restaurant.email_from_address ?? "");
  const [replyTo, setReplyTo] = useState(restaurant.email_reply_to ?? restaurant.email ?? "");
  const [testTo, setTestTo] = useState(restaurant.email ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function call(action: string, extra: Record<string, any> = {}) {
    setBusy(action); setMsg(null);
    const res = await fetch("/api/settings/email", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...extra }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(null);
    setMsg(res.ok ? { ok: true, text: data.message ?? "Saved" } : { ok: false, text: data.error ?? "Something went wrong" });
    if (res.ok) { setApiKey(""); router.refresh(); }
  }

  const keyHint = restaurant.key_last4 ? `Saved key ending …${restaurant.key_last4} (leave empty to keep it)` : "re_xxxxxxxx";

  return (
    <Card id="email" className="p-6 bg-white scroll-mt-20">
      <div className="flex items-start gap-3 mb-4">
        <div className="bg-sky-50 p-2.5 rounded-lg"><Mail className="w-5 h-5 text-sky-600" /></div>
        <div className="flex-1">
          <h3 className="font-semibold flex items-center gap-2">
            Email campaigns
            {connected && <span className="text-xs font-medium bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full inline-flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> Connected</span>}
          </h3>
          <p className="text-sm text-muted-foreground">
            Send campaigns by email through your own Resend account. You pay Resend directly for what you send. Customers who give their email when checking in are added automatically, and each email has an unsubscribe link.
          </p>
        </div>
      </div>

      {/* Guide */}
      <button type="button" onClick={() => setOpen(!open)} className="w-full flex items-center justify-between text-sm font-medium text-slate-700 bg-slate-50 rounded-lg px-4 py-2.5">
        How to set up Resend (5 steps)
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ol className="mt-3 space-y-3">
          {STEPS.map((s, i) => (
            <li key={i} className="flex gap-3">
              <span className="w-6 h-6 shrink-0 rounded-full bg-sky-600 text-white text-xs font-bold flex items-center justify-center">{i + 1}</span>
              <div className="text-sm">
                <div className="font-semibold text-slate-800">{s.title}</div>
                <p className="text-slate-600 mt-0.5">{s.body}</p>
                {s.link && (
                  <a href={s.link} target="_blank" rel="noreferrer" className="text-sky-700 text-xs font-medium inline-flex items-center gap-1 mt-1">
                    Open in Resend <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}

      {/* Form */}
      <div className="grid gap-4 sm:grid-cols-2 mt-5">
        <div className="sm:col-span-2 space-y-1.5">
          <Label>Resend API key</Label>
          <Input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={keyHint} autoComplete="off" />
        </div>
        <div className="space-y-1.5">
          <Label>Sender name</Label>
          <Input value={fromName} onChange={(e) => setFromName(e.target.value)} placeholder="Mama's Kitchen" />
        </div>
        <div className="space-y-1.5">
          <Label>Send from (on your verified domain)</Label>
          <Input type="email" value={fromAddress} onChange={(e) => setFromAddress(e.target.value)} placeholder="offers@yourdomain.com" />
        </div>
        <div className="sm:col-span-2 space-y-1.5">
          <Label>Replies go to <span className="text-muted-foreground font-normal">(optional)</span></Label>
          <Input type="email" value={replyTo} onChange={(e) => setReplyTo(e.target.value)} placeholder="you@yourdomain.com" />
        </div>
      </div>
      <div className="flex flex-wrap gap-2 mt-4">
        <Button onClick={() => call("save", { apiKey, fromName, fromAddress, replyTo })} disabled={!!busy}>
          {busy === "save" ? "Checking…" : "Save & check"}
        </Button>
        {connected && (
          <Button variant="outline" onClick={() => { if (confirm("Turn off email campaigns? Your saved API key will be removed.")) call("disconnect"); }} disabled={!!busy}>
            Disconnect
          </Button>
        )}
      </div>

      {connected && (
        <div className="mt-5 pt-4 border-t flex flex-col sm:flex-row gap-2 sm:items-end">
          <div className="flex-1 space-y-1.5">
            <Label>Send a test email to</Label>
            <Input type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
          </div>
          <Button variant="outline" onClick={() => call("test", { to: testTo })} disabled={!!busy}>
            {busy === "test" ? "Sending…" : "Send test email"}
          </Button>
        </div>
      )}

      {msg && <p className={`text-sm mt-3 ${msg.ok ? "text-emerald-600" : "text-red-600"}`}>{msg.text}</p>}
    </Card>
  );
}

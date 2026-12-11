"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import {
  BookOpen, ChevronDown, Copy, CheckCircle2, ExternalLink, Building2, Code2, Phone,
  KeyRound, CreditCard, FileText, Webhook, Send, QrCode, Users, Megaphone, CheckCheck,
  Circle, ArrowRight, ArrowDown, Clock, AlertTriangle, Lightbulb,
} from "lucide-react";

interface Props {
  webhookUrl: string;
  verifyToken: string;
  status: {
    phoneNumberId: boolean;
    businessAccountId: boolean;
    accessToken: boolean;
    templateName: boolean;
    appSecret: boolean;
  };
}

// Longer fixed wording around the 3 variables so Meta doesn't reject it for "too many variables"
export const TEMPLATE_BODY =
  "Hi {{1}}, thank you for being a valued guest at {{2}}. We have something special for you:\n\n{{3}}\n\nWe look forward to welcoming you back soon. Reply STOP to stop receiving these messages.";

/* ───────────────────────── small building blocks ───────────────────────── */

function CopyField({ label, value, mono = true }: { label: string; value: string; mono?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-2">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">{label}</div>
      <div className="flex items-start gap-2 bg-slate-900 text-slate-100 rounded-lg px-3 py-2">
        <code className={`flex-1 text-xs break-all whitespace-pre-wrap ${mono ? "font-mono" : ""}`}>{value}</code>
        <button
          type="button"
          onClick={async () => { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
          className="shrink-0 text-slate-300 hover:text-white"
          aria-label={`Copy ${label}`}
        >
          {copied ? <CheckCircle2 className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}

function Ext({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-blue-600 font-medium hover:underline">
      {children} <ExternalLink className="w-3 h-3" />
    </a>
  );
}

/** A tiny "screenshot-like" mock of the screen the user should be looking at. */
function Screen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-3 rounded-lg border border-slate-200 overflow-hidden shadow-sm bg-white">
      <div className="flex items-center gap-1.5 bg-slate-100 px-3 py-1.5 border-b">
        <span className="w-2 h-2 rounded-full bg-red-300" />
        <span className="w-2 h-2 rounded-full bg-amber-300" />
        <span className="w-2 h-2 rounded-full bg-green-300" />
        <span className="ml-2 text-[11px] text-slate-500 truncate">{title}</span>
      </div>
      <div className="p-3 text-xs text-slate-600 space-y-1.5">{children}</div>
    </div>
  );
}

function Path({ items }: { items: string[] }) {
  return (
    <div className="flex flex-wrap items-center gap-1 mt-2">
      {items.map((it, i) => (
        <span key={i} className="flex items-center gap-1">
          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 text-[11px] font-semibold border border-blue-100">{it}</span>
          {i < items.length - 1 && <ArrowRight className="w-3 h-3 text-slate-400" />}
        </span>
      ))}
    </div>
  );
}

function Tip({ kind = "tip", children }: { kind?: "tip" | "warn"; children: ReactNode }) {
  const warn = kind === "warn";
  return (
    <div className={`mt-3 flex gap-2 rounded-lg px-3 py-2 text-xs ${warn ? "bg-amber-50 text-amber-800 border border-amber-200" : "bg-emerald-50 text-emerald-800 border border-emerald-200"}`}>
      {warn ? <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> : <Lightbulb className="w-4 h-4 shrink-0 mt-0.5" />}
      <div>{children}</div>
    </div>
  );
}

function Step({ n, icon: Icon, title, time, children }: { n: number; icon: any; title: string; time?: string; children: ReactNode }) {
  return (
    <li className="relative pl-12 pb-7 last:pb-0">
      <span className="absolute left-[19px] top-10 bottom-0 w-px bg-slate-200" aria-hidden />
      <span className="absolute left-0 top-0 w-10 h-10 rounded-full bg-green-600 text-white flex items-center justify-center font-bold shadow">
        {n}
      </span>
      <div className="flex items-center gap-2 flex-wrap">
        <Icon className="w-4 h-4 text-green-700" />
        <h4 className="font-semibold text-slate-800">{title}</h4>
        {time && <span className="text-[11px] text-slate-400 flex items-center gap-1"><Clock className="w-3 h-3" />{time}</span>}
      </div>
      <div className="text-sm text-slate-600 mt-1 leading-relaxed">{children}</div>
    </li>
  );
}

function Section({ id, open, onToggle, badge, title, subtitle, children }: {
  id: string; open: boolean; onToggle: (id: string) => void; badge: string; title: string; subtitle: string; children: ReactNode;
}) {
  return (
    <div className="border rounded-xl overflow-hidden">
      <button type="button" onClick={() => onToggle(id)} className="w-full flex items-center gap-3 px-4 py-3 bg-slate-50 hover:bg-slate-100 text-left">
        <span className="text-[11px] font-bold px-2 py-1 rounded-md bg-green-600 text-white shrink-0">{badge}</span>
        <span className="flex-1">
          <span className="block font-semibold text-slate-800">{title}</span>
          <span className="block text-xs text-slate-500">{subtitle}</span>
        </span>
        <ChevronDown className={`w-5 h-5 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="p-4 sm:p-5 bg-white"><ol>{children}</ol></div>}
    </div>
  );
}

/* ───────────────────────────── the guide ───────────────────────────── */

export function WhatsAppSetupGuide({ webhookUrl, verifyToken, status }: Props) {
  const [open, setOpen] = useState<string | null>("how");
  const toggle = (id: string) => setOpen((cur) => (cur === id ? null : id));

  const checklist = [
    { label: "Phone Number ID", done: status.phoneNumberId },
    { label: "Business Account ID", done: status.businessAccountId },
    { label: "Permanent access token", done: status.accessToken },
    { label: "Approved template name", done: status.templateName },
    { label: "App Secret (delivery tracking & opt-ins)", done: status.appSecret },
  ];
  const total = checklist.length;
  const doneCount = checklist.filter((c) => c.done).length;

  return (
    <Card className="p-5 sm:p-6 bg-white">
      <div className="flex items-start gap-4 mb-5">
        <div className="bg-green-100 p-3 rounded-lg shrink-0">
          <BookOpen className="w-5 h-5 text-green-700" />
        </div>
        <div className="flex-1">
          <h3 className="font-semibold text-base">WhatsApp setup guide</h3>
          <p className="text-sm text-slate-500 mt-0.5">
            Follow these steps once to connect your own WhatsApp Business number. After that, sending a campaign takes under a minute.
          </p>
        </div>
      </div>

      {/* Progress checklist */}
      <div className="rounded-xl border bg-slate-50 p-4 mb-5">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-semibold text-slate-700">Your setup progress</span>
          <span className={`text-xs font-bold ${doneCount === total ? "text-green-600" : "text-slate-500"}`}>{doneCount}/{total} done</span>
        </div>
        <div className="h-2 rounded-full bg-slate-200 overflow-hidden mb-3">
          <div className="h-full bg-green-500 transition-all" style={{ width: `${(doneCount / total) * 100}%` }} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {checklist.map((c) => (
            <div key={c.label} className="flex items-center gap-2 text-sm">
              {c.done ? <CheckCircle2 className="w-4 h-4 text-green-600" /> : <Circle className="w-4 h-4 text-slate-300" />}
              <span className={c.done ? "text-slate-700" : "text-slate-400"}>{c.label}</span>
            </div>
          ))}
        </div>
        {doneCount === total && (
          <p className="text-xs text-green-700 mt-3 font-medium">✓ You&apos;re connected. Head to Campaigns to send your first message.</p>
        )}
      </div>

      <div className="space-y-3">
        {/* ─── How it works ─── */}
        <div className="border rounded-xl overflow-hidden">
          <button type="button" onClick={() => toggle("how")} className="w-full flex items-center gap-3 px-4 py-3 bg-slate-50 hover:bg-slate-100 text-left">
            <span className="text-[11px] font-bold px-2 py-1 rounded-md bg-slate-700 text-white shrink-0">START</span>
            <span className="flex-1">
              <span className="block font-semibold text-slate-800">How it works</span>
              <span className="block text-xs text-slate-500">The big picture in 30 seconds</span>
            </span>
            <ChevronDown className={`w-5 h-5 text-slate-400 transition-transform ${open === "how" ? "rotate-180" : ""}`} />
          </button>
          {open === "how" && (
            <div className="p-4 sm:p-5 bg-white">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 text-center">
                {[
                  { icon: QrCode, t: "Customer scans your QR", d: "Then confirms on WhatsApp" },
                  { icon: Users, t: "Elevate groups them", d: "New, loyal, inactive…" },
                  { icon: Megaphone, t: "You create a campaign", d: "Pick audience + message" },
                  { icon: Send, t: "Sent via WhatsApp", d: "From YOUR business number" },
                  { icon: CheckCheck, t: "Results tracked", d: "Delivered & who came back" },
                ].map((s, i, arr) => (
                  <div key={s.t} className="flex flex-col sm:flex-row items-center gap-2 flex-1">
                    <div className="flex-1 w-full rounded-lg border bg-green-50/60 p-3">
                      <s.icon className="w-5 h-5 text-green-700 mx-auto" />
                      <div className="text-xs font-semibold text-slate-800 mt-1">{s.t}</div>
                      <div className="text-[11px] text-slate-500">{s.d}</div>
                    </div>
                    {i < arr.length - 1 && (
                      <>
                        <ArrowRight className="w-4 h-4 text-slate-300 hidden sm:block shrink-0" />
                        <ArrowDown className="w-4 h-4 text-slate-300 sm:hidden" />
                      </>
                    )}
                  </div>
                ))}
              </div>
              <div className="grid sm:grid-cols-3 gap-2 mt-4 text-xs">
                <div className="rounded-lg bg-slate-50 p-3"><b className="text-slate-700">Your number, your brand.</b> Messages come from your restaurant&apos;s own WhatsApp Business number using Meta&apos;s official WhatsApp Cloud API.</div>
                <div className="rounded-lg bg-slate-50 p-3"><b className="text-slate-700">Meta charges per message.</b> Marketing messages are billed by Meta to the card you add in WhatsApp Manager (a few cents each).</div>
                <div className="rounded-lg bg-slate-50 p-3"><b className="text-slate-700">Approved templates only.</b> WhatsApp only lets businesses start conversations with a template Meta has approved. You create one once (Part 3).</div>
              </div>
            </div>
          )}
        </div>

        {/* ─── Part 1: Meta account + app ─── */}
        <Section id="p1" open={open === "p1"} onToggle={toggle} badge="PART 1" title="Create your Meta business & app" subtitle="About 10 minutes · done on a computer">
          <Step n={1} icon={Building2} title="Create a Meta Business portfolio" time="3 min">
            Go to <Ext href="https://business.facebook.com/overview">business.facebook.com</Ext> and log in with your Facebook account. Click <b>Create a business portfolio</b> and enter your restaurant&apos;s name, your name and business email.
            <Tip>Already run Facebook/Instagram ads for the restaurant? You probably have one. Just use it.</Tip>
          </Step>
          <Step n={2} icon={Code2} title="Create a developer app" time="5 min">
            Open <Ext href="https://developers.facebook.com/apps">developers.facebook.com/apps</Ext> and click <b>Create app</b>.
            <Path items={["Create app", "Use case: Connect with customers through WhatsApp", "Business portfolio: your restaurant", "Create app"]} />
            <Screen title="developers.facebook.com › Create an app">
              <div className="font-semibold text-slate-800">What do you want your app to do?</div>
              <div className="flex items-center gap-2 rounded-md border-2 border-green-500 bg-green-50 px-2 py-1.5"><Circle className="w-3 h-3 fill-green-600 text-green-600" /> Connect with customers through WhatsApp</div>
              <div className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-slate-400"><Circle className="w-3 h-3" /> Other use cases…</div>
            </Screen>
          </Step>
          <Step n={3} icon={Phone} title="Add your restaurant's phone number" time="3 min">
            In your new app, open <b>WhatsApp → API Setup</b>, scroll to <b>Step 5: Add a phone number</b> and click <b>Add phone number</b>. Enter your display name (your restaurant name), category <b>Restaurant</b>, then the number and the code Meta sends by SMS or call.
            <Tip kind="warn">
              The number can&apos;t be active on the normal WhatsApp or WhatsApp Business phone app at the same time. Use a new SIM, or delete the WhatsApp account on that number first.
            </Tip>
          </Step>
        </Section>

        {/* ─── Part 2: credentials ─── */}
        <Section id="p2" open={open === "p2"} onToggle={toggle} badge="PART 2" title="Copy your credentials into Elevate" subtitle="Fill in the form below">
          <Step n={4} icon={Phone} title="Copy the Phone Number ID and Business Account ID">
            Still on <b>WhatsApp → API Setup</b>, choose your restaurant number in the <b>From</b> dropdown. Copy the two IDs underneath into the form below.
            <Screen title="WhatsApp › API Setup">
              <div className="flex justify-between gap-2"><span>From</span><span className="font-medium text-slate-800">+256 7XX XXX XXX ▾</span></div>
              <div className="flex justify-between gap-2 rounded bg-yellow-50 px-1 border border-yellow-200"><span>Phone number ID</span><span className="font-mono text-slate-800">1234567890123 → <b>Phone Number ID</b></span></div>
              <div className="flex justify-between gap-2 rounded bg-yellow-50 px-1 border border-yellow-200"><span>WhatsApp Business Account ID</span><span className="font-mono text-slate-800">9876543210987 → <b>WABA ID</b></span></div>
            </Screen>
            <p className="mt-2 text-xs text-slate-500">The <b>App ID</b> is shown at the top of your app dashboard (App settings → Basic).</p>
          </Step>
          <Step n={5} icon={KeyRound} title="Create a permanent access token" time="4 min">
            The token on the API Setup page expires after 24 hours. Don&apos;t use it. Make a permanent one instead:
            <Path items={["business.facebook.com", "Settings", "Users", "System users", "+ Add (Admin)"]} />
            <ol className="list-decimal ml-5 mt-2 space-y-1 text-sm">
              <li>Click <b>Assign assets</b>. Select your <b>app</b> and your <b>WhatsApp account</b>, and give each <b>Full control</b>.</li>
              <li>Click <b>Generate new token</b>, choose your app, set expiry to <b>Never</b>.</li>
              <li>Tick <code className="bg-slate-100 px-1 rounded">whatsapp_business_messaging</code> and <code className="bg-slate-100 px-1 rounded">whatsapp_business_management</code>.</li>
              <li>Copy the token and paste it into <b>Permanent Access Token</b> below.</li>
            </ol>
            <Tip kind="warn">Meta shows the token only once. Paste it straight into Elevate and click Save.</Tip>
          </Step>
          <Step n={6} icon={CreditCard} title="Add a payment card in WhatsApp Manager" time="2 min">
            Meta bills marketing messages directly. Without a card, campaigns will fail.
            <Path items={["business.facebook.com", "Settings", "WhatsApp accounts", "your account", "Payment settings"]} />
          </Step>
        </Section>

        {/* ─── Part 3: template ─── */}
        <Section id="p3" open={open === "p3"} onToggle={toggle} badge="PART 3" title="Create your message template" subtitle="One-time · Meta approves it in minutes to 24 h">
          <Step n={7} icon={FileText} title="Create the template exactly like this">
            Open <Ext href="https://business.facebook.com/wa/manage/message-templates/">WhatsApp Manager → Message templates</Ext> and click <b>Create template</b>.
            <div className="grid sm:grid-cols-2 gap-2 mt-3 text-xs">
              <div className="rounded-lg border p-2"><div className="text-slate-400">Category</div><div className="font-semibold text-slate-800">Marketing</div></div>
              <div className="rounded-lg border p-2"><div className="text-slate-400">Name</div><div className="font-semibold text-slate-800 font-mono">elevate_campaign</div></div>
              <div className="rounded-lg border p-2 sm:col-span-2 border-amber-300 bg-amber-50"><div className="text-amber-700">Language</div><div className="font-semibold text-slate-800">English <span className="font-normal text-amber-700">(choose plain &quot;English&quot;, not &quot;English (US)&quot; or &quot;English (UK)&quot;)</span></div></div>
            </div>
            <CopyField label="Body (copy & paste exactly)" value={TEMPLATE_BODY} mono={false} />
            <p className="text-xs text-slate-500 mt-2">When Meta asks for sample values, enter e.g. <i>Mary</i> for {"{{1}}"}, <i>your restaurant name</i> for {"{{2}}"}, and <i>Enjoy 20% off this weekend!</i> for {"{{3}}"}. Already approved the older, shorter template? It still works — no need to change it.</p>

            <div className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">What your customers will see</div>
            <div className="mt-1 rounded-xl bg-[#e5ddd5] p-3 max-w-xs">
              <div className="bg-white rounded-lg rounded-tl-none shadow-sm px-3 py-2 text-[13px] text-slate-800 leading-snug">
                Hi <b className="text-green-700">Mary</b>, thank you for being a valued guest at <b className="text-green-700">Mama&apos;s Kitchen</b>. We have something special for you:
                <br /><br />
                <b className="text-green-700">Enjoy 20% off this weekend! Show this message at the till.</b>
                <br /><br />
                We look forward to welcoming you back soon. Reply STOP to stop receiving these messages.
                <div className="text-[10px] text-slate-400 text-right mt-1">12:30 ✓✓</div>
              </div>
            </div>
            <div className="flex flex-wrap gap-3 mt-2 text-[11px] text-slate-500">
              <span><b className="text-green-700">{"{{1}}"}</b> customer name</span>
              <span><b className="text-green-700">{"{{2}}"}</b> restaurant name</span>
              <span><b className="text-green-700">{"{{3}}"}</b> your campaign message</span>
            </div>
          </Step>
          <Step n={8} icon={CheckCircle2} title="Once approved, enter the template name">
            When the template shows <span className="px-1.5 py-0.5 rounded bg-green-100 text-green-700 text-xs font-semibold">Active</span>, type its exact name (e.g. <code className="bg-slate-100 px-1 rounded">elevate_campaign</code>) into <b>Message Template Name</b> below and click <b>Save Credentials</b>.
          </Step>
        </Section>

        {/* ─── Part 4: delivery tracking ─── */}
        <Section id="p4" open={open === "p4"} onToggle={toggle} badge="PART 4" title="Turn on delivery tracking & opt-ins" subtitle="Webhook + App Secret">
          <Step n={9} icon={Webhook} title="Connect the webhook">
            In your developer app, go to:
            <Path items={["WhatsApp", "Configuration", "Webhook", "Edit"]} />
            <CopyField label="Callback URL" value={webhookUrl} />
            <CopyField label="Verify token" value={verifyToken} />
            <p className="mt-2">Click <b>Verify and save</b>. Then, under <b>Webhook fields</b>, click <b>Subscribe</b> next to <b>messages</b>.</p>
            <p className="mt-3">Finally, copy your <b>App Secret</b> into the form below:</p>
            <Path items={["App settings", "Basic", "App secret", "Show"]} />
            <Tip>The App Secret lets Elevate check that delivery updates really come from Meta, and turns on the <b>&quot;Get offers on WhatsApp&quot;</b> button customers see after checking in.</Tip>
          </Step>
        </Section>

        {/* ─── Part 5: campaigns ─── */}
        <Section id="p5" open={open === "p5"} onToggle={toggle} badge="PART 5" title="Send your first campaign" subtitle="Takes under a minute once you're set up">
          <Step n={10} icon={QrCode} title="Collect customers with your QR code">
            Print the <b>Check-in QR code</b> (further up on this page) and put it on tables and at the till. After checking in, customers tap <b>&quot;Get offers on WhatsApp&quot;</b> and press Send. The same button shows on the menu and after ordering until they join. That confirms the number is theirs and that they want your offers. Only confirmed customers receive campaigns, and anyone can reply <b>STOP</b> to unsubscribe.
            <Tip>Encourage it at the table: &quot;Tap the green button after you check in to get our weekly specials.&quot;</Tip>
          </Step>
          <Step n={11} icon={Megaphone} title="Build the campaign">
            Go to <Link href="/campaigns?new=true" className="text-blue-600 font-medium hover:underline">Campaigns → New campaign</Link> and fill in the 5 steps:
            <div className="grid gap-2 mt-3">
              {[
                ["1", "Audience", "All, Loyal, New, or Inactive (30 days+): win back people who stopped coming."],
                ["2", "Campaign type", "Win back · Promotion · Reward loyal customers."],
                ["3", "Name & message", "Short and specific: what's the offer and when does it end? Keep it on one line; this becomes {{3}}."],
                ["4", "Duration", "How long Elevate tracks returning visits to measure results."],
                ["5", "Schedule (optional)", "Pick a time, or skip it and press Send Now."],
              ].map(([n, t, d]) => (
                <div key={n} className="flex gap-3 items-start rounded-lg border p-2.5">
                  <span className="w-6 h-6 shrink-0 rounded-full bg-primary text-white text-xs font-bold flex items-center justify-center">{n}</span>
                  <div><div className="text-sm font-semibold text-slate-800">{t}</div><div className="text-xs text-slate-500">{d}</div></div>
                </div>
              ))}
            </div>
            <Tip>Lunch offers work best sent 10–11 am, dinner offers 4–5 pm. The AI timing card on the Campaigns page suggests the best time for your customers.</Tip>
          </Step>
          <Step n={12} icon={CheckCheck} title="Track the results">
            The Campaigns page shows <b>Sent, Delivered, Failed</b> and <b>Returned</b> for each campaign. Open a campaign to see exactly which customers came back during its duration, and what they ordered.
            <Tip kind="warn">
              New WhatsApp numbers can message up to <b>250 customers a day</b>. Meta raises this automatically as you send good-quality messages, and faster once your business is verified in Business Settings → Security Center.
            </Tip>
          </Step>
        </Section>
      </div>

      <div className="mt-5 rounded-lg bg-slate-50 border p-3 text-xs text-slate-600">
        <b className="text-slate-700">Campaign not sending?</b> Check: (1) all 4 items above are ✓; (2) the template is <i>Approved</i> and its language is plain <i>English</i>; (3) a payment card is added in WhatsApp Manager; (4) the customer&apos;s number includes the country code. The Campaigns page shows how many messages failed for each campaign.
      </div>
    </Card>
  );
}

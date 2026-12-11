"use client";

import { friendlyDbError } from "@/lib/subscription";
import { CampaignOffer, EMPTY_OFFER, offerIsValid, type CampaignOfferValue, type OfferMenuItem } from "@/components/campaigns/campaign-offer";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { Users, Heart, UserPlus, Flame, Send, Star, Clock, Calendar, CheckCircle2, AlertCircle, Lock, Repeat, Moon, Cake, Share2, Megaphone, Gift, Hand, Zap, Wand2, SlidersHorizontal } from "lucide-react";
import { CAMPAIGN_AUDIENCES, CAMPAIGN_TYPES, audienceAllowed, typeAllowed, planLabel } from "@/lib/campaign-options";
import { parseDays, parseHours, parseFlashHours } from "@/lib/schedule-parse";
import type { MessageTemplate, AudienceSegment, CampaignType } from "@/types/database";

interface Props {
  restaurantId: string;
  restaurantName: string;
  templates: MessageTemplate[];
  segmentCounts: Record<string, number>;
  campaignLimitReached?: boolean;
  menuItems?: OfferMenuItem[];
  currency?: string;
  reach?: { whatsapp: Record<string, number>; email: Record<string, number> } | null;
  emailEnabled?: boolean;
  tier?: string;
}

type Channel = "whatsapp" | "email" | "both";

const AUD_ICON: Record<string, any> = {
  all: Users, inactive_30d: Moon, loyal: Heart, new: UserPlus, returning: Repeat,
  inactive_60d: Moon, inactive_90d: Moon, birthday_this_month: Cake, referrers: Share2, custom: SlidersHorizontal,
};
const AUD_COLOR: Record<string, string> = {
  all: "bg-blue-100 text-blue-700", inactive_30d: "bg-orange-100 text-orange-700", loyal: "bg-emerald-100 text-emerald-700",
  new: "bg-sky-100 text-sky-700", returning: "bg-indigo-100 text-indigo-700", inactive_60d: "bg-orange-100 text-orange-700",
  inactive_90d: "bg-red-100 text-red-700", birthday_this_month: "bg-pink-100 text-pink-700", referrers: "bg-purple-100 text-purple-700",
};
const TYPE_ICON: Record<string, any> = {
  win_back: Flame, promotion: Send, general: Megaphone, loyalty_reward: Star, welcome: Hand, referral: Share2, birthday: Gift, seasonal: Calendar, happy_hour: Clock, flash_sale: Zap, custom: Wand2,
};

function localDatetimeToISO(local: string): string {
  if (!local) return "";
  return new Date(local).toISOString();
}

const DURATION_PRESETS = [
  { label: "1 week",    days: 7 },
  { label: "2 weeks",   days: 14 },
  { label: "30 days",   days: 30 },
  { label: "3 months",  days: 90 },
];

function minDatetime(): string {
  return new Date(Date.now() + 60_000).toISOString().slice(0, 16);
}

export function CampaignBuilder({ restaurantId, restaurantName, templates, segmentCounts, campaignLimitReached = false, menuItems = [], currency = "ZMW", reach = null, emailEnabled = false, tier = "basic" }: Props) {
  const router = useRouter();
  const [selectedAudience, setSelectedAudience] = useState<AudienceSegment>("all");
  const [selectedType, setSelectedType]         = useState<CampaignType>("promotion");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [campaignName, setCampaignName]         = useState("");
  const [messageBody, setMessageBody]           = useState("");
  const [channel, setChannel]                   = useState<Channel>("whatsapp");
  const [emailSubject, setEmailSubject]         = useState("");
  const [offer, setOffer]                       = useState<CampaignOfferValue>(EMPTY_OFFER);

  // Happy hour (days + hours), flash sale (hours), custom group (filters) — Premium
  const [happyDays, setHappyDays]   = useState<number[]>([1, 2, 3, 4, 5]);
  const [happyStart, setHappyStart] = useState("15:00");
  const [happyEnd, setHappyEnd]     = useState("17:00");
  const [flashHours, setFlashHours] = useState<number>(3);
  const [customFilter, setCustomFilter] = useState({ min_visits: "", max_visits: "", min_days_away: "", max_days_away: "" });
  const [customReach, setCustomReach]   = useState<{ whatsapp: number; email: number } | null>(null);
  const [scheduleTouched, setScheduleTouched] = useState(false); // once set by hand, stop auto-filling
  const [flashTouched, setFlashTouched]       = useState(false);

  // duration (required)
  const [durationDays, setDurationDays]         = useState<number>(30);
  const [customEndsAt, setCustomEndsAt]         = useState("");
  const [useCustomDuration, setUseCustomDuration] = useState(false);

  // scheduling (optional)
  const [showSchedule, setShowSchedule]         = useState(false);
  const [scheduledAt, setScheduledAt]           = useState("");

  const [saving, setSaving]   = useState(false);
  const [toast, setToast]     = useState<{ type: "success" | "error"; msg: string } | null>(null);

  const filteredTemplates = templates.filter((t) => t.category === selectedType);

  // Opened from the 2-week summary email ("Send a win-back offer")
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("preset") !== "winback") return;
    setSelectedAudience("inactive_30d");
    setSelectedType("win_back");
    setCampaignName("Win-back offer");
    setMessageBody("We've missed you! Come back this week and enjoy 15% off your meal. We'd love to see you again.");
    setOffer((o) => ({ ...o, enabled: true, type: "percent", value: "15", wholeMenu: true } as any));
  }, []);

  const handleTemplateChange = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const tpl = templates.find((t) => t.id === templateId);
    if (tpl) {
      // Strip auto-added greeting so textarea shows only the offer/body
      const cleaned = tpl.body
        .replace(/^Hi \{\{customer_name\}\}[,.]?\s*/i, "")
        .replace(/\{\{restaurant_name\}\}/g, restaurantName)
        .trim();
      setMessageBody(cleaned);
      if (!campaignName) setCampaignName(tpl.name);
    }
  };

  const previewMessage = `Hi John, thank you for being a valued guest at ${restaurantName}. We have something special for you: ${messageBody.trim().replace(/\{\{referral_link\}\}/g, "https://…/c/your-restaurant?ref=JOHN42")} We look forward to welcoming you back soon. Reply STOP to stop receiving these messages.`;

  // Upgrade nudges: the words describe a feature this plan doesn't have
  const lower = messageBody.toLowerCase();
  const nudges: string[] = [];
  const lvl = tier === "premium" ? 3 : tier === "pro" ? 2 : 1;
  if (lvl < 3 && /happy\s*hour/.test(lower)) nudges.push("Want the discount to only work during set hours (e.g. 15:00–17:00) with a banner on the menu? That's the Happy Hour campaign on Premium.");
  if (lvl < 3 && /(flash\s*sale|next \d+\s*hours?|today only|only \d+\s*hours?|for \d+\s*hours)/.test(lower)) nudges.push("For a sale that lasts only a few hours, with a countdown and one order per customer, use Flash Sale on Premium. Normal campaigns run at least 3 days.");
  if (lvl < 3 && /birthday/.test(lower)) nudges.push("Birthday Treat on Premium sends this only to customers with a birthday this month.");
  if (lvl < 2 && /(christmas|easter|valentine|independence|new year|holiday|festive|eid|heroes)/.test(lower)) nudges.push("Holiday & Seasonal on Pro switches the offer on and off by itself and shows a holiday banner on your menu.");
  if (lvl < 2 && /(loyal|regulars|vip)/.test(lower)) nudges.push("Want to send this only to your loyal customers? Targeting loyal and returning customers is on Pro.");

  // Tone tip: Meta can reject or limit pushy marketing
  const capsWords = (messageBody.match(/\b[A-Z]{3,}\b/g) ?? []).filter((w) => !["WHATSAPP", "STOP", "BOGOF", "VIP", "BBQ"].includes(w));
  const pushy = /(act now|limited time|hurry|last chance!!|!!!|buy now)/i.test(messageBody) || capsWords.length >= 3;

  const isHappy = selectedType === "happy_hour";
  const isFlash = selectedType === "flash_sale";

  // Days / hours / sale length written in the message
  const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const plannedSend = showSchedule && scheduledAt ? new Date(scheduledAt) : new Date();
  const msgDays = isHappy ? parseDays(messageBody) : null;
  const msgHours = isHappy ? parseHours(messageBody) : null;
  const msgFlash = isFlash ? parseFlashHours(messageBody, plannedSend) : null;

  // Auto-fill the buttons from the words (until the owner sets them by hand)
  useEffect(() => {
    if (isHappy && !scheduleTouched) {
      if (msgDays) setHappyDays(msgDays);
      if (msgHours) { setHappyStart(msgHours.start); setHappyEnd(msgHours.end); }
    }
    if (isFlash && !flashTouched && msgFlash) setFlashHours(msgFlash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messageBody, selectedType, scheduledAt, showSchedule]);

  // Words and settings must agree, or customers are told one thing and charged another
  const sameDays = (a: number[], b: number[]) => a.length === b.length && a.every((d) => b.includes(d));
  const mismatches: string[] = [];
  if (isHappy && msgDays && !sameDays(msgDays, happyDays))
    mismatches.push(`Your message says ${msgDays.map((d) => DAY_SHORT[d]).join(", ")} but the days ticked are ${happyDays.map((d) => DAY_SHORT[d]).join(", ") || "none"}.`);
  if (isHappy && msgHours && (msgHours.start !== happyStart || msgHours.end !== happyEnd))
    mismatches.push(`Your message says ${msgHours.start}–${msgHours.end} but the happy hour is set to ${happyStart}–${happyEnd}.`);
  if (isFlash && msgFlash && msgFlash !== flashHours)
    mismatches.push(`Your message suggests ${msgFlash} hour${msgFlash > 1 ? "s" : ""} but the sale length is ${flashHours} hour${flashHours > 1 ? "s" : ""}.`);
  const flashEnds = new Date(plannedSend.getTime() + flashHours * 3600 * 1000);
  const filterJson = () => Object.fromEntries(Object.entries(customFilter).filter(([, v]) => v !== "").map(([k, v]) => [k, Number(v)]));

  // Live count for the Custom group
  useEffect(() => {
    if (selectedAudience !== ("custom" as AudienceSegment)) return;
    const t = setTimeout(async () => {
      const { data } = await createClient().rpc("get_custom_reach", { p_restaurant_id: restaurantId, p_filter: filterJson() });
      setCustomReach((data as any) ?? { whatsapp: 0, email: 0 });
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customFilter, selectedAudience]);

  // How many customers this reaches on the chosen channel(s)
  const reachFor = (seg: string, ch: Channel) => {
    if (seg === "custom") {
      if (!customReach) return 0;
      return ch === "whatsapp" ? customReach.whatsapp : ch === "email" ? customReach.email : customReach.whatsapp + customReach.email;
    }
    if (!reach) return segmentCounts[seg] || 0;
    const wa = reach.whatsapp?.[seg] ?? 0, em = reach.email?.[seg] ?? 0;
    return ch === "whatsapp" ? wa : ch === "email" ? em : wa + em;
  };
  const audienceCount = reachFor(selectedAudience, channel);
  const usesEmail = channel !== "whatsapp";

  const showToast = (type: "success" | "error", msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 4000);
  };

  const resetForm = () => {
    setCampaignName("");
    setMessageBody("");
    setEmailSubject("");
    setSelectedTemplateId("");
    setScheduledAt("");
    setShowSchedule(false);
    setDurationDays(30);
    setCustomEndsAt("");
    setUseCustomDuration(false);
  };

  const handleSend = async (scheduleMode: "now" | "later") => {
    if (!campaignName.trim() || !messageBody.trim()) {
      showToast("error", "Please fill in campaign name and message.");
      return;
    }
    if (scheduleMode === "later" && !scheduledAt) {
      showToast("error", "Please choose a send date and time.");
      return;
    }
    if (usesEmail && !emailSubject.trim()) {
      showToast("error", "Add an email subject line.");
      return;
    }
    if ((isHappy || isFlash) && !offer.enabled) {
      showToast("error", `A ${isHappy ? "Happy Hour" : "Flash Sale"} needs a discount: tick "Add a menu offer" and pick the dishes.`);
      return;
    }
    if (mismatches.length) {
      showToast("error", "Your message and the times don't match — fix the red warning first.");
      return;
    }
    if (isHappy && (happyDays.length === 0 || !happyStart || !happyEnd || happyStart >= happyEnd)) {
      showToast("error", "Pick the happy hour days and a start time before the end time.");
      return;
    }
    if (!offerIsValid(offer)) {
      showToast("error", "Please finish the menu offer: set a discount and pick dishes (or untick it).");
      return;
    }

    setSaving(true);

    const sendTime = scheduleMode === "now"
      ? new Date().toISOString()
      : localDatetimeToISO(scheduledAt);

    let campaignEndsAt: string;
    if (isFlash) {
      campaignEndsAt = new Date(new Date(sendTime).getTime() + flashHours * 3600 * 1000).toISOString();
    } else if (useCustomDuration && customEndsAt) {
      if (new Date(localDatetimeToISO(customEndsAt)).getTime() - new Date(sendTime).getTime() < 3 * 24 * 3600 * 1000) {
        setSaving(false);
        showToast("error", "Campaigns run for at least 3 days. For a short sale, use a Flash Sale (Premium).");
        return;
      }
      campaignEndsAt = localDatetimeToISO(customEndsAt);
    } else {
      const d = new Date(sendTime);
      d.setDate(d.getDate() + durationDays);
      campaignEndsAt = d.toISOString();
    }

    const supabase = createClient();
    const { data: inserted, error } = await supabase.from("campaigns").insert({
      restaurant_id:    restaurantId,
      name:             campaignName,
      campaign_type:    selectedType,
      audience_segment: selectedAudience,
      template_id:      selectedTemplateId || null,
      message_body:     messageBody,
      channel,
      email_subject:    usesEmail ? emailSubject.trim() : null,
      audience_count:   audienceCount,
      custom_filter:    selectedAudience === ("custom" as AudienceSegment) ? filterJson() : null,
      status:           "scheduled",
      scheduled_at:     sendTime,
      ends_at:          campaignEndsAt,
    }).select("id");

    if (error || !inserted?.length) {
      setSaving(false);
      showToast("error", friendlyDbError(error?.message ?? "Failed to create campaign"));
      return;
    }

    // Trigger Inngest — fires immediately or at scheduledAt
    const triggerRes = await fetch("/api/campaigns/trigger", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        campaignId: inserted[0].id,
        offer: offer.enabled
          ? {
              type: offer.type, value: Number(offer.value), wholeMenu: offer.wholeMenu, itemIds: offer.itemIds,
              ...(isHappy ? { schedule: { days: happyDays, start: happyStart, end: happyEnd } } : {}),
            }
          : null,
      }),
    });
    if (!triggerRes.ok) {
      const t = await triggerRes.json().catch(() => ({}));
      setSaving(false);
      showToast("error", t?.error ?? "Could not start the campaign.");
      return;
    }

    setSaving(false);
    resetForm();
    router.refresh();

    showToast(
      "success",
      scheduleMode === "now"
        ? `Campaign queued — sending to ${audienceCount} customers now.`
        : `Campaign scheduled for ${new Date(sendTime).toLocaleString()}.`
    );

    if (scheduleMode === "now") {
      const campaignId = inserted[0].id;
      const supabaseClient = createClient();
      const poll = setInterval(async () => {
        const { data } = await supabaseClient
          .from("campaigns")
          .select("status")
          .eq("id", campaignId)
          .single();
        if (data?.status === "completed" || data?.status === "failed") {
          clearInterval(poll);
          router.refresh();
        }
      }, 4000);
      setTimeout(() => clearInterval(poll), 120_000);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <Card className="lg:col-span-2 p-6 bg-white">
        <h2 className="text-xl font-semibold mb-6">Create Campaign</h2>

        {/* Channel */}
        <div className="mb-6">
          <div className="font-medium mb-3">Send by</div>
          <div className="grid grid-cols-3 gap-2">
            {([
              { id: "whatsapp", label: "WhatsApp", emoji: "💬" },
              { id: "email", label: "Email", emoji: "✉️" },
              { id: "both", label: "Both", emoji: "💬✉️" },
            ] as { id: Channel; label: string; emoji: string }[]).map((c) => {
              const disabled = c.id !== "whatsapp" && !emailEnabled;
              return (
                <button key={c.id} type="button" disabled={disabled} onClick={() => setChannel(c.id)}
                  className={`p-3 rounded-lg border-2 text-sm font-medium transition-all ${channel === c.id ? "border-primary bg-primary/5" : "border-slate-200 hover:border-slate-300"} disabled:opacity-40 disabled:cursor-not-allowed`}>
                  <div className="text-lg leading-none mb-1">{c.emoji}</div>{c.label}
                </button>
              );
            })}
          </div>
          {!emailEnabled && (
            <p className="text-xs text-slate-500 mt-2">
              Want to send by email too? <a href="/settings#email" className="text-primary underline">Connect your Resend account in Settings</a> — you pay Resend directly.
            </p>
          )}
          {channel === "both" && <p className="text-xs text-slate-500 mt-2">Customers with both get the WhatsApp message and the email.</p>}
        </div>

        {/* Step 1 — Audience */}
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-3">
            <span className="w-5 h-5 rounded-full bg-primary text-white text-xs flex items-center justify-center font-medium">1</span>
            <span className="font-medium">Select Audience</span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {CAMPAIGN_AUDIENCES.map((aud) => {
              const Icon = AUD_ICON[aud.id] ?? Users;
              const allowed = audienceAllowed(tier, aud.id);
              const count = reachFor(aud.id, channel);
              const isSelected = selectedAudience === aud.id;
              return (
                <button
                  key={aud.id}
                  type="button"
                  title={allowed ? aud.hint : `Available on ${planLabel(aud.minPlan)} — upgrade in Billing`}
                  onClick={() => allowed ? setSelectedAudience(aud.id as AudienceSegment) : showToast("error", `"${aud.label}" is available on the ${planLabel(aud.minPlan)} plan. Upgrade in Billing.`)}
                  className={`relative p-3 rounded-lg border-2 text-left transition-all ${
                    isSelected ? "border-primary bg-primary/5" : "border-slate-200 hover:border-slate-300"
                  } ${allowed ? "" : "opacity-55"}`}
                >
                  <div className="absolute top-2 right-2">
                    {allowed
                      ? <Badge variant="outline" className="text-xs">{count}</Badge>
                      : <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-500 bg-slate-100 rounded px-1.5 py-0.5"><Lock className="w-2.5 h-2.5" />{planLabel(aud.minPlan)}</span>}
                  </div>
                  <div className={`w-8 h-8 rounded-lg ${AUD_COLOR[aud.id] ?? "bg-slate-100 text-slate-600"} flex items-center justify-center mb-2`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="text-sm font-medium">{aud.label}</div>
                  <div className="text-[11px] text-slate-400 leading-tight">{aud.hint}</div>
                </button>
              );
            })}
          </div>
        </div>

        {selectedAudience === ("custom" as AudienceSegment) && (
          <div className="-mt-3 mb-6 rounded-lg border bg-slate-50 p-3">
            <p className="text-xs font-semibold text-slate-600 mb-2">Custom group — set your own rules</p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="text-slate-500">Visits from
                <Input type="number" min={0} value={customFilter.min_visits} onChange={(e) => setCustomFilter({ ...customFilter, min_visits: e.target.value })} className="mt-1 h-8" placeholder="any" />
              </label>
              <label className="text-slate-500">Visits up to
                <Input type="number" min={0} value={customFilter.max_visits} onChange={(e) => setCustomFilter({ ...customFilter, max_visits: e.target.value })} className="mt-1 h-8" placeholder="any" />
              </label>
              <label className="text-slate-500">Last visit at least (days ago)
                <Input type="number" min={0} value={customFilter.min_days_away} onChange={(e) => setCustomFilter({ ...customFilter, min_days_away: e.target.value })} className="mt-1 h-8" placeholder="any" />
              </label>
              <label className="text-slate-500">Last visit at most (days ago)
                <Input type="number" min={0} value={customFilter.max_days_away} onChange={(e) => setCustomFilter({ ...customFilter, max_days_away: e.target.value })} className="mt-1 h-8" placeholder="any" />
              </label>
            </div>
            <p className="text-xs text-slate-600 mt-2">Matches <b>{reachFor("custom", channel)}</b> customers on {channel === "both" ? "WhatsApp + email" : channel}.</p>
          </div>
        )}

        {/* Step 2 — Campaign Type */}
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-3">
            <span className="w-5 h-5 rounded-full bg-primary text-white text-xs flex items-center justify-center font-medium">2</span>
            <span className="font-medium">Choose Campaign Type</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {CAMPAIGN_TYPES.map((type) => {
              const Icon = TYPE_ICON[type.id] ?? Send;
              const allowed = typeAllowed(tier, type.id);
              const isSelected = selectedType === type.id;
              return (
                <button
                  key={type.id}
                  type="button"
                  onClick={() => {
                    if (!allowed) { showToast("error", `"${type.label}" is available on the ${planLabel(type.minPlan)} plan. Upgrade in Billing.`); return; }
                    setSelectedType(type.id as CampaignType); setSelectedTemplateId(""); setMessageBody(type.suggestion);
                    if (type.id === "happy_hour" || type.id === "flash_sale") setOffer((o) => ({ ...o, enabled: true }));
                  }}
                  className={`p-3 rounded-lg border-2 flex items-center gap-2 transition-all ${
                    isSelected ? "border-primary bg-primary/5" : "border-slate-200 hover:border-slate-300"
                  } ${allowed ? "" : "opacity-55"}`}
                >
                  <Icon className="w-4 h-4 text-orange-500 shrink-0" />
                  <span className="text-sm font-medium text-left flex-1">{type.label}</span>
                  {!allowed && <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-500 bg-slate-100 rounded px-1.5 py-0.5"><Lock className="w-2.5 h-2.5" />{planLabel(type.minPlan)}</span>}
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 3 — Compose */}
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-3">
            <span className="w-5 h-5 rounded-full bg-primary text-white text-xs flex items-center justify-center font-medium">3</span>
            <span className="font-medium">Compose Message</span>
          </div>

          <input
            type="text"
            value={campaignName}
            onChange={(e) => setCampaignName(e.target.value)}
            placeholder="Campaign name (e.g. April Win-back)"
            className="w-full mb-3 px-3 py-2 border rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />

          <select
            value={selectedTemplateId}
            onChange={(e) => handleTemplateChange(e.target.value)}
            className="w-full mb-3 px-3 py-2 border rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="">Select template (optional)</option>
            {filteredTemplates.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>

          {usesEmail && (
            <input
              type="text"
              value={emailSubject}
              onChange={(e) => setEmailSubject(e.target.value)}
              placeholder="Email subject (e.g. We miss you — 20% off this week 🍽️)"
              className="w-full mb-3 px-3 py-2 border rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          )}

          <textarea
            value={messageBody}
            onChange={(e) => setMessageBody(e.target.value)}
            placeholder={`e.g. Come back and enjoy 20% off your next meal. We have missed you!`}
            rows={4}
            className="w-full px-3 py-2 border rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <p className="text-xs text-slate-500 mt-1">
            Just write your offer or message. The greeting{channel !== "whatsapp" ? ", your logo and the unsubscribe link are" : " and closing are"} added automatically when sent.
          </p>

          {nudges.length > 0 && (
            <div className="mt-2 space-y-1">
              {nudges.map((n) => (
                <p key={n} className="text-xs bg-indigo-50 text-indigo-800 border border-indigo-100 rounded-md px-3 py-2">
                  💡 {n} <a href="/billing" className="font-semibold underline">Upgrade</a>
                </p>
              ))}
            </div>
          )}
          {pushy && (
            <p className="mt-2 text-xs bg-amber-50 text-amber-800 border border-amber-200 rounded-md px-3 py-2">
              ⚠️ Tone tip: WhatsApp can block messages that feel pushy (ALL CAPS, &quot;ACT NOW&quot;, &quot;LIMITED TIME&quot;, lots of !!!). Friendly and specific works better, e.g. &quot;25% off pizza until Sunday — see you soon!&quot;
            </p>
          )}

          {messageBody && channel !== "email" && (
            <div className="mt-3 p-3 rounded-lg bg-green-50 border border-green-100">
              <p className="text-xs text-slate-500 mb-1">WhatsApp preview</p>
              <p className="text-sm text-slate-700">{previewMessage}</p>
            </div>
          )}
          {messageBody && usesEmail && (
            <div className="mt-3 rounded-lg border bg-slate-50 p-3">
              <p className="text-xs text-slate-500 mb-2">Email preview</p>
              <div className="bg-white rounded-lg border p-4 text-sm text-slate-700 space-y-2">
                <div className="text-xs text-slate-400">Subject: <b className="text-slate-700">{emailSubject || "(add a subject)"}</b></div>
                <div className="text-center font-semibold">{restaurantName}</div>
                <p>Hi John,</p>
                <p className="whitespace-pre-line">{messageBody.trim()}</p>
                {offer.enabled && <div className="rounded-md bg-violet-50 border border-violet-200 text-violet-800 font-semibold text-center py-2">Your offer shows here</div>}
                <p className="text-[11px] text-slate-400 text-center pt-2">Unsubscribe link added automatically</p>
              </div>
            </div>
          )}
        </div>

        {/* Menu offer (optional) — tied to Step 3's message */}
        <div className="mb-6">
          <CampaignOffer message={messageBody} items={menuItems} currency={currency} value={offer} onChange={setOffer} />
          {isHappy && (
            <div className="mt-3 rounded-lg border border-violet-200 bg-violet-50 p-3">
              <p className="text-sm font-semibold text-violet-800 mb-2">🍹 Happy hour times</p>
              <div className="flex gap-1 mb-2">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, i) => (
                  <button key={d} type="button" onClick={() => { setScheduleTouched(true); setHappyDays(happyDays.includes(i) ? happyDays.filter((x) => x !== i) : [...happyDays, i].sort()); }}
                    className={`flex-1 text-xs py-1.5 rounded border ${happyDays.includes(i) ? "bg-violet-600 border-violet-600 text-white" : "bg-white text-slate-600"}`}>{d}</button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <Input type="time" value={happyStart} onChange={(e) => { setScheduleTouched(true); setHappyStart(e.target.value); }} className="w-28 h-8" />
                <span className="text-slate-400">to</span>
                <Input type="time" value={happyEnd} onChange={(e) => { setScheduleTouched(true); setHappyEnd(e.target.value); }} className="w-28 h-8" />
              </div>
              <p className="text-[11px] text-violet-700 mt-2">The discount only works during these hours (restaurant time), every chosen day until the campaign ends. Days and times you write in the message fill these in automatically. Tip: pick your quietest hours.</p>
            </div>
          )}
          {isFlash && (
            <p className="mt-3 text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              ⚡ Flash sale: shows a countdown on the menu and each customer can use it on one order only.
              {" "}<b>Ends {flashEnds.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</b>
              {" "}({flashHours} hour{flashHours > 1 ? "s" : ""} after {showSchedule && scheduledAt ? "the scheduled send" : "sending"}). Words like &quot;today only&quot; or &quot;for 3 hours&quot; set this automatically.
            </p>
          )}
          {mismatches.length > 0 && (
            <div className="mt-3 rounded-lg border-2 border-red-300 bg-red-50 px-3 py-2 space-y-1">
              {mismatches.map((m) => <p key={m} className="text-xs text-red-700 font-medium">⛔ {m}</p>)}
              <p className="text-[11px] text-red-600">Change the message or the settings so they match — this campaign can&apos;t be sent until they do.</p>
            </div>
          )}
        </div>

        {/* Step 4 — Campaign Duration (required) */}
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-3">
            <span className="w-5 h-5 rounded-full bg-primary text-white text-xs flex items-center justify-center font-medium">4</span>
            <span className="font-medium">{isFlash ? "Flash Sale Length" : "Campaign Duration"}</span>
            <span className="text-xs text-slate-400">{isFlash ? "How long the sale lasts after sending" : "How long should this campaign track returning customers?"}</span>
          </div>

          {isFlash ? (
            <div className="flex flex-wrap gap-2">
              {Array.from(new Set([1, 2, 3, 6, 12, 24, flashHours])).sort((a, b) => a - b).map((h) => (
                <button key={h} type="button" onClick={() => { setFlashTouched(true); setFlashHours(h); }}
                  className={`px-3 py-1.5 rounded-lg border text-sm font-medium ${flashHours === h ? "border-red-500 bg-red-50 text-red-700" : "border-slate-200 text-slate-600"}`}>
                  {h} hour{h > 1 ? "s" : ""}
                </button>
              ))}
            </div>
          ) : (<>

          <div className="flex flex-wrap gap-2 mb-3">
            {DURATION_PRESETS.map((p) => (
              <button
                key={p.days}
                type="button"
                onClick={() => { setDurationDays(p.days); setUseCustomDuration(false); }}
                className={`px-3 py-1.5 rounded-lg border text-sm font-medium transition-all ${
                  !useCustomDuration && durationDays === p.days
                    ? "border-primary bg-primary/5 text-primary"
                    : "border-slate-200 text-slate-600 hover:border-slate-300"
                }`}
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setUseCustomDuration(true)}
              className={`px-3 py-1.5 rounded-lg border text-sm font-medium transition-all ${
                useCustomDuration
                  ? "border-primary bg-primary/5 text-primary"
                  : "border-slate-200 text-slate-600 hover:border-slate-300"
              }`}
            >
              Custom date
            </button>
          </div>

          {useCustomDuration && (
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
              <Input
                type="datetime-local"
                min={new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString().slice(0, 16)}
                value={customEndsAt}
                onChange={(e) => setCustomEndsAt(e.target.value)}
                className="text-sm max-w-xs"
                placeholder="End date"
              />
            </div>
          )}

          {!useCustomDuration && (
            <p className="text-xs text-slate-400 mt-1">
              Campaign runs for <span className="font-medium text-slate-600">{durationDays} days</span> from send time — returns within this window are counted as campaign-driven.
            </p>
          )}
          </>)}
        </div>

        {/* Step 5 — Schedule send time (optional) */}
        <div>
          <div className="flex items-center gap-2 mb-3">
            <span className="w-5 h-5 rounded-full bg-primary text-white text-xs flex items-center justify-center font-medium">5</span>
            <span className="font-medium">When to Send</span>
            <span className="text-xs text-slate-400">(optional — leave blank to send immediately)</span>
          </div>

          <button
            type="button"
            onClick={() => { setShowSchedule((s) => !s); if (showSchedule) setScheduledAt(""); }}
            className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium transition-all ${
              showSchedule ? "border-primary bg-primary/5 text-primary" : "border-slate-200 text-slate-600 hover:border-slate-300"
            }`}
          >
            <Clock className="w-4 h-4" />
            {showSchedule ? "Cancel scheduling" : "Schedule for a specific time"}
          </button>

          {showSchedule && (
            <div className="mt-3 p-4 bg-slate-50 rounded-lg border max-w-xs">
              <Label htmlFor="scheduled_at" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5">
                <Clock className="w-3.5 h-3.5" /> Send date &amp; time
              </Label>
              <Input
                id="scheduled_at"
                type="datetime-local"
                min={minDatetime()}
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className="text-sm"
              />
            </div>
          )}
        </div>
      </Card>

      {/* Sidebar */}
      <div className="space-y-4">
        {/* Audience count */}
        <Card className="p-6 bg-white">
          <h3 className="text-base font-semibold mb-3">Audience Summary</h3>
          <div className="text-center py-3">
            <div className="text-5xl font-bold text-primary">{audienceCount}</div>
            <p className="text-sm text-slate-500 mt-1">customers will receive this</p>
          </div>
          {audienceCount === 0 && (
            <p className="text-xs text-center text-orange-500 mt-1">No customers in this segment yet</p>
          )}
        </Card>

        {/* Actions */}
        <Card className="p-5 bg-white space-y-3">
          {/* Send Now */}
          <Button
            className="w-full"
            disabled={saving || audienceCount === 0 || !campaignName.trim() || !messageBody.trim() || campaignLimitReached || mismatches.length > 0}
            onClick={() => handleSend("now")}
          >
            <Send className="w-4 h-4 mr-2" />
            {saving ? "Saving..." : "Send Now"}
          </Button>

          <div className="border-t pt-3">
            <Button
              variant="outline"
              className="w-full"
              disabled={saving || !scheduledAt || audienceCount === 0 || !campaignName.trim() || !messageBody.trim() || campaignLimitReached || mismatches.length > 0}
              onClick={() => handleSend("later")}
            >
              <Clock className="w-4 h-4 mr-2" />
              Schedule Campaign
            </Button>
            {!scheduledAt && (
              <p className="text-xs text-center text-slate-400 mt-1">Set a send time in Step 5 first</p>
            )}
          </div>
        </Card>

        {/* Toast */}
        {toast && (
          <div className={`flex items-start gap-2 p-3 rounded-lg text-sm ${
            toast.type === "success" ? "bg-green-50 text-green-700 border border-green-200" : "bg-red-50 text-red-700 border border-red-200"
          }`}>
            {toast.type === "success"
              ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
            {toast.msg}
          </div>
        )}
      </div>
    </div>
  );
}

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
import { Users, Heart, UserPlus, Flame, Send, Star, Clock, Calendar, CheckCircle2, AlertCircle } from "lucide-react";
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
}

type Channel = "whatsapp" | "email" | "both";

const audiences = [
  { id: "all" as AudienceSegment,        label: "All Customers",    icon: Users,    color: "bg-blue-100 text-blue-700" },
  { id: "loyal" as AudienceSegment,      label: "Loyal Customers",  icon: Heart,    color: "bg-emerald-100 text-emerald-700" },
  { id: "new" as AudienceSegment,        label: "New Customers",    icon: UserPlus, color: "bg-blue-100 text-blue-700" },
  { id: "inactive_30d" as AudienceSegment, label: "Inactive (30d+)", icon: Users,   color: "bg-orange-100 text-orange-700" },
];

const campaignTypes = [
  { id: "win_back" as CampaignType,       label: "Win Back Customers",      icon: Flame },
  { id: "promotion" as CampaignType,      label: "Send Promotion",          icon: Send },
  { id: "loyalty_reward" as CampaignType, label: "Reward Loyal Customers",  icon: Star },
];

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

export function CampaignBuilder({ restaurantId, restaurantName, templates, segmentCounts, campaignLimitReached = false, menuItems = [], currency = "ZMW", reach = null, emailEnabled = false }: Props) {
  const router = useRouter();
  const [selectedAudience, setSelectedAudience] = useState<AudienceSegment>("all");
  const [selectedType, setSelectedType]         = useState<CampaignType>("promotion");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [campaignName, setCampaignName]         = useState("");
  const [messageBody, setMessageBody]           = useState("");
  const [channel, setChannel]                   = useState<Channel>("whatsapp");
  const [emailSubject, setEmailSubject]         = useState("");
  const [offer, setOffer]                       = useState<CampaignOfferValue>(EMPTY_OFFER);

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

  const previewMessage = `Hi John, here's a message from ${restaurantName}: ${messageBody.trim()} Reply STOP to stop receiving offers.`;

  // How many customers this reaches on the chosen channel(s)
  const reachFor = (seg: string, ch: Channel) => {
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
    if (!offerIsValid(offer)) {
      showToast("error", "Please finish the menu offer: set a discount and pick dishes (or untick it).");
      return;
    }

    setSaving(true);

    const sendTime = scheduleMode === "now"
      ? new Date().toISOString()
      : localDatetimeToISO(scheduledAt);

    let campaignEndsAt: string;
    if (useCustomDuration && customEndsAt) {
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
          ? { type: offer.type, value: Number(offer.value), wholeMenu: offer.wholeMenu, itemIds: offer.itemIds }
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
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {audiences.map((aud) => {
              const Icon = aud.icon;
              const count = reachFor(aud.id, channel);
              const isSelected = selectedAudience === aud.id;
              return (
                <button
                  key={aud.id}
                  onClick={() => setSelectedAudience(aud.id)}
                  className={`relative p-3 rounded-lg border-2 text-left transition-all ${
                    isSelected ? "border-primary bg-primary/5" : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="absolute top-2 right-2">
                    <Badge variant="outline" className="text-xs">{count}</Badge>
                  </div>
                  <div className={`w-8 h-8 rounded-lg ${aud.color} flex items-center justify-center mb-2`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="text-sm font-medium">{aud.label}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 2 — Campaign Type */}
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-3">
            <span className="w-5 h-5 rounded-full bg-primary text-white text-xs flex items-center justify-center font-medium">2</span>
            <span className="font-medium">Choose Campaign Type</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {campaignTypes.map((type) => {
              const Icon = type.icon;
              const isSelected = selectedType === type.id;
              return (
                <button
                  key={type.id}
                  onClick={() => { setSelectedType(type.id); setSelectedTemplateId(""); setMessageBody(""); }}
                  className={`p-3 rounded-lg border-2 flex items-center gap-2 transition-all ${
                    isSelected ? "border-primary bg-primary/5" : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <Icon className="w-4 h-4 text-orange-500" />
                  <span className="text-sm font-medium">{type.label}</span>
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
        </div>

        {/* Step 4 — Campaign Duration (required) */}
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-3">
            <span className="w-5 h-5 rounded-full bg-primary text-white text-xs flex items-center justify-center font-medium">4</span>
            <span className="font-medium">Campaign Duration</span>
            <span className="text-xs text-slate-400">How long should this campaign track returning customers?</span>
          </div>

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
                min={minDatetime()}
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
            disabled={saving || audienceCount === 0 || !campaignName.trim() || !messageBody.trim() || campaignLimitReached}
            onClick={() => handleSend("now")}
          >
            <Send className="w-4 h-4 mr-2" />
            {saving ? "Saving..." : "Send Now"}
          </Button>

          <div className="border-t pt-3">
            <Button
              variant="outline"
              className="w-full"
              disabled={saving || !scheduledAt || audienceCount === 0 || !campaignName.trim() || !messageBody.trim() || campaignLimitReached}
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

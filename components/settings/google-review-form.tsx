"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Star, CheckCircle2, AlertCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface Props {
  restaurantId: string;
  initialUrl: string | null;
}

export function GoogleReviewForm({ restaurantId, initialUrl }: Props) {
  const supabase = createClient();
  const [url, setUrl] = useState(initialUrl ?? "");
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");

  async function save() {
    setSaving(true);
    setStatus("idle");
    // Accept links pasted without https://
    let clean = url.trim();
    if (clean && !/^https?:\/\//i.test(clean)) clean = `https://${clean}`;
    if (clean) setUrl(clean);
    const { error } = await supabase
      .from("restaurants")
      .update({ google_review_url: clean || null })
      .eq("id", restaurantId);
    setSaving(false);
    setStatus(error ? "error" : "saved");
    setTimeout(() => setStatus("idle"), 3000);
  }

  return (
    <Card className="p-6 bg-white">
      <div className="flex items-center gap-3 mb-4">
        <div className="bg-yellow-50 p-2.5 rounded-lg">
          <Star className="w-5 h-5 text-yellow-500" />
        </div>
        <div>
          <h3 className="font-semibold">Google Review Link</h3>
          <p className="text-sm text-slate-500">Customers with a 4+ rating will be prompted to leave a Google review.</p>
        </div>
      </div>
      <div className="flex gap-2">
        <Input
          placeholder="https://g.page/r/your-review-link"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          className="flex-1"
        />
        <Button onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
      {url.trim() && (
        <a href={/^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`} target="_blank" rel="noopener noreferrer"
          className="inline-block text-xs text-blue-600 underline mt-2">Test this link →</a>
      )}
      <details className="mt-3 text-xs text-slate-500">
        <summary className="cursor-pointer font-medium text-slate-600">Where do I find my review link?</summary>
        <ol className="list-decimal ml-4 mt-2 space-y-1">
          <li>Open Google Maps (or business.google.com) signed in as the restaurant owner.</li>
          <li>Open your restaurant&apos;s Business Profile and tap <b>Ask for reviews</b> (or <b>Get more reviews</b>).</li>
          <li>Copy the link (it looks like g.page/r/… ) and paste it here, then Save.</li>
        </ol>
        <p className="mt-2">Your restaurant needs a Google Business Profile first. Customers who rate 4–5 stars after ordering will see a button to review you on Google.</p>
      </details>
      {status === "saved" && (
        <p className="text-sm text-green-600 flex items-center gap-1 mt-2">
          <CheckCircle2 className="w-4 h-4" /> Saved successfully
        </p>
      )}
      {status === "error" && (
        <p className="text-sm text-red-600 flex items-center gap-1 mt-2">
          <AlertCircle className="w-4 h-4" /> Failed to save. Please try again.
        </p>
      )}
    </Card>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Globe, CheckCircle2, AlertCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { COUNTRY_LIST, getCountry, type CountryCode } from "@/lib/countries";

interface Props {
  restaurantId: string;
  initialCountry: string | null;
}

export function CountryForm({ restaurantId, initialCountry }: Props) {
  const supabase = createClient();
  const router = useRouter();
  const [country, setCountry] = useState<CountryCode>(getCountry(initialCountry).code);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");

  async function save() {
    setSaving(true);
    setStatus("idle");
    const { error } = await supabase
      .from("restaurants")
      .update({ country, timezone: getCountry(country).timezone })
      .eq("id", restaurantId);
    setSaving(false);
    setStatus(error ? "error" : "saved");
    if (!error) router.refresh();
    setTimeout(() => setStatus("idle"), 3000);
  }

  return (
    <Card className="p-6 bg-white">
      <div className="flex items-center gap-3 mb-4">
        <div className="bg-blue-50 p-2.5 rounded-lg">
          <Globe className="w-5 h-5 text-blue-600" />
        </div>
        <div>
          <h3 className="font-semibold">Country &amp; Currency</h3>
          <p className="text-sm text-slate-500">Sets your currency, timezone and the Airtel Money number you pay to.</p>
        </div>
      </div>
      <div className="flex gap-2">
        <select
          value={country}
          onChange={(e) => setCountry(e.target.value as CountryCode)}
          className="flex h-10 flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {COUNTRY_LIST.map((c) => (
            <option key={c.code} value={c.code}>{c.name} ({c.currency})</option>
          ))}
        </select>
        <Button onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
      {status === "saved" && (
        <p className="text-sm text-green-600 flex items-center gap-1 mt-2">
          <CheckCircle2 className="w-4 h-4" /> Saved successfully
        </p>
      )}
      {status === "error" && (
        <p className="text-sm text-red-600 flex items-center gap-1 mt-2">
          <AlertCircle className="w-4 h-4" /> Could not save. Please try again.
        </p>
      )}
    </Card>
  );
}

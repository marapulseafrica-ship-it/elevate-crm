"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { UserCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const ERRORS: Record<string, string> = {
  invalid_code: "That code wasn't recognised. Check it with your agent.",
  already_linked: "Your restaurant is already linked to an agent.",
  too_late: "Agent codes can only be added within 30 days of signing up.",
  no_restaurant: "Restaurant not found.",
};

export function AgentCodeForm({ linkedAgent, canAdd }: { linkedAgent: string | null; canAdd: boolean }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function save() {
    if (!code.trim()) return;
    setSaving(true);
    setMsg(null);
    const { data, error } = await createClient().rpc("claim_referral", { p_code: code.trim() });
    setSaving(false);
    const res = data as any;
    if (error || !res?.ok) {
      setMsg({ ok: false, text: ERRORS[res?.error] ?? error?.message ?? "Something went wrong" });
      return;
    }
    setMsg({ ok: true, text: `Linked to ${res.agent}` });
    router.refresh();
  }

  if (!linkedAgent && !canAdd) return null;

  return (
    <Card className="p-6 bg-white">
      <div className="flex items-center gap-3 mb-3">
        <div className="bg-purple-50 p-2.5 rounded-lg"><UserCheck className="w-5 h-5 text-purple-600" /></div>
        <div>
          <h3 className="font-semibold">Your ElevateAI agent</h3>
          <p className="text-sm text-muted-foreground">
            {linkedAgent ? "This agent helped you get started and is your contact for support." : "Did an agent help you sign up? Enter their code."}
          </p>
        </div>
      </div>
      {linkedAgent ? (
        <p className="text-sm font-medium text-emerald-700 bg-emerald-50 rounded-md px-3 py-2">✓ {linkedAgent}</p>
      ) : (
        <div className="flex gap-2">
          <Input placeholder="e.g. EA72BD8" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
          <Button onClick={save} disabled={saving || !code.trim()}>{saving ? "Saving…" : "Add"}</Button>
        </div>
      )}
      {msg && <p className={`text-sm mt-2 ${msg.ok ? "text-emerald-600" : "text-red-600"}`}>{msg.text}</p>}
    </Card>
  );
}

"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Wrench, Check } from "lucide-react";
import { PaymentInstructionsModal } from "./payment-instructions-modal";
import type { PlanConfig } from "@/lib/plans";

// Optional one-time service: ElevateAI connects the restaurant's WhatsApp Business + Resend email
export function SetupServiceCard({ feeUsd, restaurantId, countryCode, usdRate, localLabel }: {
  feeUsd: number; restaurantId: string; countryCode: string; usdRate: number; localLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const plan: PlanConfig = {
    name: "setup_fee", label: "WhatsApp & email setup", price: `$${feeUsd}`, priceNote: "one-time",
    color: "slate", customers: 0, campaigns: 0, menuItems: 0, features: [], notIncluded: [],
  };
  return (
    <>
      <Card className="p-5 bg-white flex flex-col md:flex-row md:items-center gap-4 justify-between">
        <div className="flex gap-3">
          <div className="bg-sky-50 p-2.5 rounded-lg h-fit"><Wrench className="w-5 h-5 text-sky-600" /></div>
          <div>
            <h3 className="font-semibold">Want us to set it up for you?</h3>
            <p className="text-sm text-slate-500">We connect your WhatsApp Business number and your Resend email account, create your message template and send a test — so you can start sending campaigns.</p>
            <ul className="text-xs text-slate-500 mt-2 space-y-0.5">
              {["WhatsApp Business API connected", "Campaign template submitted to Meta", "Resend email & domain connected", "Test campaign sent"].map((f) => (
                <li key={f} className="flex items-center gap-1.5"><Check className="w-3 h-3 text-emerald-500" />{f}</li>
              ))}
            </ul>
          </div>
        </div>
        <div className="md:text-right shrink-0">
          <div className="text-2xl font-bold">${feeUsd} <span className="text-sm font-normal text-slate-500">one-time</span></div>
          <div className="text-xs text-slate-400 mb-2">≈ {localLabel}</div>
          <button onClick={() => setOpen(true)} className="bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold px-4 py-2 rounded-lg">
            Pay for setup
          </button>
        </div>
      </Card>
      {open && (
        <PaymentInstructionsModal plan={plan} restaurantId={restaurantId} countryCode={countryCode} usdRate={usdRate} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

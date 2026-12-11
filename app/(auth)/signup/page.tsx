"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MessageSquare } from "lucide-react";
import { COUNTRY_LIST, getCountry, type CountryCode } from "@/lib/countries";
import { PLANS, type PlanTier } from "@/lib/plans";

export default function SignupPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [restaurantName, setRestaurantName] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [country, setCountry] = useState<CountryCode | "">("");
  const [referralCode, setReferralCode] = useState("");
  const [plan, setPlan] = useState<PlanTier>("basic");
  const [codeFromLink, setCodeFromLink] = useState(false);

  // Agent sign-up links look like /signup?ref=EA12345
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get("ref");
    if (ref) { setReferralCode(ref.toUpperCase().trim()); setCodeFromLink(true); }
  }, []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!country) {
      setError("Please select your country.");
      return;
    }
    setLoading(true);
    setError(null);

    const supabase = createClient();
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email,
      password,
    });

    if (authError) {
      setError(authError.message);
      setLoading(false);
      return;
    }

    if (!authData.user) {
      setError("Account creation failed. Please try again.");
      setLoading(false);
      return;
    }

    // Create the restaurant for this user
    const slug = restaurantName.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
    const { error: restError } = await supabase.from("restaurants").insert({
      owner_user_id: authData.user.id,
      name: restaurantName,
      slug: `${slug}-${authData.user.id.slice(0, 6)}`,
      email,
      whatsapp_number: whatsappNumber,
      country,
      timezone: getCountry(country).timezone,
      subscription_tier: plan,   // first month free; the database sets the trial dates
    });

    if (restError) {
      setError(`Account created, but restaurant setup failed: ${restError.message}`);
      setLoading(false);
      return;
    }

    // Link this restaurant to the agent who brought it in
    if (referralCode.trim()) {
      const { data: claim } = await supabase.rpc("claim_referral", { p_code: referralCode.trim() });
      if (claim && !(claim as any).ok && (claim as any).error === "invalid_code") {
        // Account is created; let them know the code didn't match and they can add it in Settings
        window.alert("Your account is ready, but that agent code wasn't recognised. You can add it later in Settings.");
      }
    }

    router.push("/dashboard");
    router.refresh();
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 to-blue-50 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-3 text-center">
          <div className="flex justify-center">
            <div className="bg-primary/10 p-3 rounded-xl">
              <MessageSquare className="w-8 h-8 text-primary" />
            </div>
          </div>
          <CardTitle className="text-2xl">Create your account</CardTitle>
          <CardDescription>Start managing your restaurant&apos;s customers</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSignup} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="restaurantName">Restaurant name</Label>
              <Input
                id="restaurantName"
                placeholder="Pizza Palace"
                value={restaurantName}
                onChange={(e) => setRestaurantName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="country">Country</Label>
              <select
                id="country"
                value={country}
                onChange={(e) => setCountry(e.target.value as CountryCode)}
                required
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="" disabled>Select your country</option>
                {COUNTRY_LIST.map((c) => (
                  <option key={c.code} value={c.code}>{c.name} ({c.currency})</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="whatsapp">WhatsApp number</Label>
              <Input
                id="whatsapp"
                placeholder={getCountry(country || "ZM").phoneExample}
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="you@restaurant.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                placeholder="Min 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={6}
                required
              />
            </div>
            <div className="space-y-2">
              <Label>Choose your plan <span className="text-emerald-600 font-semibold">— first month free</span></Label>
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(PLANS) as PlanTier[]).map((k) => (
                  <button key={k} type="button" onClick={() => setPlan(k)}
                    className={`rounded-lg border-2 p-2.5 text-center transition-all ${plan === k ? "border-primary bg-primary/5" : "border-slate-200 hover:border-slate-300"}`}>
                    <div className="text-sm font-semibold">{PLANS[k].label}</div>
                    <div className="text-xs text-slate-500">{PLANS[k].price}/mo</div>
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {plan === "basic" && "1,000 customers · 5 campaigns/month · QR menu up to 40 dishes"}
                {plan === "pro" && "5,000 customers · 20 campaigns/month · unlimited menu + AI insights & analytics"}
                {plan === "premium" && "Unlimited customers & campaigns · everything in Pro · priority support"}
                {" "}· No payment until your free month ends.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="ref">Agent code <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Input
                id="ref"
                placeholder="e.g. EA72BD8"
                value={referralCode}
                onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                readOnly={codeFromLink}
                className={codeFromLink ? "bg-emerald-50 border-emerald-200" : ""}
              />
              <p className="text-xs text-muted-foreground">
                {codeFromLink ? "✓ Added from your agent's link" : "If an ElevateAI agent helped you, enter their code"}
              </p>
            </div>
            {error && (
              <div className="text-sm text-red-600 bg-red-50 p-3 rounded-md">{error}</div>
            )}
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Creating account..." : "Create account"}
            </Button>
            <p className="text-sm text-center text-muted-foreground">
              Already have an account?{" "}
              <Link href="/login" className="text-primary font-medium hover:underline">
                Sign in
              </Link>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

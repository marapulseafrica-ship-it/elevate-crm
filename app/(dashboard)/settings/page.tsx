import { Header } from "@/components/dashboard/header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getCurrentRestaurant } from "@/lib/queries/restaurant";
import { createClient } from "@/lib/supabase/server";
import { HelpCircle, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { WhatsAppCredentialsForm } from "@/components/settings/whatsapp-credentials-form";
import { WhatsAppSetupGuide } from "@/components/settings/whatsapp-setup-guide";
import { CheckinQrCard } from "@/components/settings/checkin-qr-card";
import { CheckinLocationCard } from "@/components/settings/checkin-location-card";
import { ProfilePictureUpload } from "@/components/settings/profile-picture-upload";
import { NotificationSettingsForm } from "@/components/settings/notification-settings-form";
import { SecuritySettingsForm } from "@/components/settings/security-settings-form";
import { GoogleReviewForm } from "@/components/settings/google-review-form";
import { CountryForm } from "@/components/settings/country-form";
import { AgentCodeForm } from "@/components/settings/agent-code-form";
import { EmailCampaignSettings } from "@/components/settings/email-campaign-settings";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { getCountry } from "@/lib/countries";

export default async function SettingsPage() {
  const restaurant = (await getCurrentRestaurant())!;
  let linkedAgent: string | null = null;
  if ((restaurant as any).referred_by_agent_id) {
    const svc = createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
    const { data: ag } = await svc.from("sales_agents").select("full_name, phone").eq("id", (restaurant as any).referred_by_agent_id).maybeSingle();
    linkedAgent = ag ? `${ag.full_name}${ag.phone ? ` · ${ag.phone}` : ""}` : "Linked";
  }
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  return (
    <>
      <Header
        title="Settings"
        searchPlaceholder="Search customers..."
        restaurantName={restaurant.name}
        userEmail={user?.email}
        restaurantId={restaurant.id}
        logoUrl={restaurant.logo_url}
      />

      <div className="p-4 md:p-6 space-y-4 max-w-4xl">
        {/* Restaurant info card */}
        <Card className="p-6 bg-white">
          <ProfilePictureUpload
            restaurantId={restaurant.id}
            restaurantName={restaurant.name}
            currentLogoUrl={restaurant.logo_url}
          />
          <div className="mt-4 pt-4 border-t">
            <h2 className="text-xl font-semibold">{restaurant.name}</h2>
            <div className="text-sm text-slate-500">{restaurant.email}</div>
            <div className="flex items-center gap-2 mt-2">
              <Link href="/billing">
                <Badge variant="active" className="capitalize cursor-pointer hover:opacity-80 transition-opacity">{restaurant.subscription_tier}</Badge>
              </Link>
              <span className="text-xs text-slate-500">{getCountry(restaurant.country).name} · {getCountry(restaurant.country).currency} · {restaurant.timezone}</span>
            </div>
          </div>
        </Card>

        {/* Agent who referred this restaurant */}
        <AgentCodeForm
          linkedAgent={linkedAgent}
          canAdd={Date.now() - new Date(restaurant.created_at).getTime() < 30 * 24 * 3600 * 1000}
        />

        {/* Country & currency */}
        <CountryForm restaurantId={restaurant.id} initialCountry={restaurant.country} />

        {/* Check-in QR Code */}
        <CheckinQrCard slug={restaurant.slug} restaurantName={restaurant.name} />

        {/* Check-in Location Lock */}
        <CheckinLocationCard
          restaurantId={restaurant.id}
          initialEnabled={restaurant.checkin_location_enabled ?? false}
          initialLat={restaurant.latitude ?? null}
          initialLng={restaurant.longitude ?? null}
        />

        {/* WhatsApp setup guide + credentials */}
        <div id="whatsapp-guide" className="scroll-mt-20">
          <WhatsAppSetupGuide
            webhookUrl={`${process.env.NEXT_PUBLIC_BASE_URL ?? "https://elevate-crm-gamma.vercel.app"}/api/webhooks/whatsapp`}
            verifyToken={process.env.WHATSAPP_VERIFY_TOKEN ?? "elevate_crm_verify_2024"}
            status={{
              phoneNumberId: !!restaurant.whatsapp_phone_number_id,
              businessAccountId: !!restaurant.whatsapp_business_account_id,
              accessToken: !!restaurant.whatsapp_access_token,
              templateName: !!restaurant.whatsapp_template_name,
              appSecret: !!(restaurant as any).whatsapp_app_secret,
            }}
          />
        </div>
        <WhatsAppCredentialsForm restaurant={restaurant} />

        {/* Email campaigns via the restaurant's own Resend account */}
        <EmailCampaignSettings restaurant={{
          name: restaurant.name, email: restaurant.email,
          email_from_name: (restaurant as any).email_from_name, email_from_address: (restaurant as any).email_from_address,
          email_reply_to: (restaurant as any).email_reply_to,
          key_last4: (restaurant as any).resend_api_key ? String((restaurant as any).resend_api_key).slice(-4) : null,
        }} />

        {/* Notification Settings */}
        <NotificationSettingsForm restaurant={restaurant} />

        {/* Google Review URL */}
        <GoogleReviewForm restaurantId={restaurant.id} initialUrl={restaurant.google_review_url ?? null} />

        {/* Security Settings */}
        <SecuritySettingsForm />

        {/* Help & Support */}
        <Card className="p-5 bg-white">
          <div className="flex items-center gap-4">
            <div className="bg-blue-50 p-3 rounded-lg">
              <HelpCircle className="w-5 h-5 text-blue-600" />
            </div>
            <div className="flex-1">
              <h3 className="font-semibold">Help &amp; Support</h3>
              <p className="text-sm text-slate-500">Visit the help center or contact support for assistance.</p>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/help">Help Center <ChevronRight className="w-4 h-4 ml-1" /></Link>
            </Button>
          </div>
        </Card>
      </div>
    </>
  );
}

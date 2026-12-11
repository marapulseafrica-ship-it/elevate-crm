import { Header } from "@/components/dashboard/header";
import { Card } from "@/components/ui/card";
import { getCurrentRestaurant } from "@/lib/queries/restaurant";
import { createClient } from "@/lib/supabase/server";
import { FAQAccordion } from "@/components/help/faq-accordion";
import {
  LayoutDashboard,
  Users,
  Send,
  BarChart3,
  Settings,
  BookOpen,
  MessageCircle,
  QrCode,
  Zap,
  Mail,
  ExternalLink,
  ArrowRight,
  CheckCircle2,
  UtensilsCrossed,
  CreditCard,
} from "lucide-react";
import Link from "next/link";

const SUPPORT_EMAIL = "elevatealsolutionsagency@gmail.com";
const SUPPORT_WHATSAPP = "260966468562";

const gettingStarted = [
  {
    step: 1,
    title: "Check your restaurant details",
    description:
      "Go to Settings → upload your logo and confirm your Country & Currency (Zambia · ZMW or Uganda · UGX). Your country sets your currency, timezone and phone code automatically.",
    href: "/settings",
    cta: "Go to Settings",
  },
  {
    step: 2,
    title: "Connect your WhatsApp Business number",
    description:
      "Follow the WhatsApp setup guide in Settings. It walks you step by step through creating your Meta app, getting your credentials, and creating your message template. The checklist shows 5/5 when you're done.",
    href: "/settings#whatsapp-guide",
    cta: "Open setup guide",
  },
  {
    step: 3,
    title: "Add your first customers",
    description:
      "Print your Check-in QR code (Settings) and place it on tables and at the till; customers register themselves. You can also add customers yourself with the Add Customer button on the Customers page.",
    href: "/customers",
    cta: "View Customers",
  },
  {
    step: 4,
    title: "Send your first campaign",
    description:
      "Go to Campaigns → New Campaign → choose an audience, a campaign type, write your message, set how long to track results, then Send Now or schedule it.",
    href: "/campaigns?new=true",
    cta: "Create Campaign",
  },
];

const featureGuides = [
  {
    icon: LayoutDashboard,
    color: "bg-blue-50 text-blue-600",
    title: "Dashboard",
    items: [
      "Four stat cards: Total Customers, Active Returning (unique customers in the last 30 days), New Customers (last 7 days) and Inactive Customers (no visit in 30+ days).",
      "The visits chart shows new vs returning visits for the last 30 days.",
      "Quick Actions take you straight to Win Back Customers, Reward Loyal Customers, Send Promotion or View All Customers.",
      "Insights and Campaign Overview show how many customers haven't returned and how your last campaign did (sent and delivered).",
    ],
  },
  {
    icon: Users,
    color: "bg-violet-50 text-violet-600",
    title: "Customers",
    items: [
      "Customers are grouped automatically: New (1 visit), Returning (2–4 visits), Loyal (5+ visits) and Inactive (no visit in 30+ days, which overrides the others).",
      "Use the tabs at the top to filter by group, and the search to find a name or phone number.",
      "Add Customer lets you register someone yourself: name, WhatsApp number (a local number is fine), and optionally email, birthday and notes.",
      "Tick 'Visiting today' to record their first visit, and only tick 'agreed to receive WhatsApp offers' if the customer said yes.",
      "A green 'WhatsApp ✓' means the customer confirmed on WhatsApp; only opted-in customers receive campaigns.",
      "Click any customer to see their details and visit history. Your plan sets how many customers you can have.",
    ],
  },
  {
    icon: Send,
    color: "bg-green-50 text-green-600",
    title: "Campaigns",
    items: [
      "Step 1 — Audience: All, Loyal, New, or Inactive (30 days+). The count shows how many customers will receive it.",
      "Step 2 — Type: Win Back Customers, Send Promotion, or Reward Loyal Customers.",
      "Step 3 — Name & message: give it a name and write your offer. Your approved WhatsApp template adds the customer's name and your restaurant name automatically.",
      "Menu offer (optional): tick 'Add a menu offer'. Elevate reads your message (e.g. '20% off all chicken'), fills in 20% and selects every chicken dish. Adjust the dishes or choose Whole menu. The discount appears on the menu and is charged at checkout, but only for customers who received this campaign, until it ends.",
      "Step 4 — Duration: how long Elevate tracks customers who come back (1 week, 2 weeks, 30 days, 3 months or custom).",
      "Step 5 — Schedule (optional): pick a date and time, or skip it and press Send Now.",
      "Results show Sent, Delivered, Failed and Returned (customers who came back during the campaign), plus orders from returning customers.",
      "Only customers who agreed to WhatsApp messages are included. Your plan sets how many campaigns you can send per month.",
    ],
  },
  {
    icon: UtensilsCrossed,
    color: "bg-amber-50 text-amber-600",
    title: "Menu & Orders",
    items: [
      "After checking in, customers see your digital menu on their phone and can place an order for their table.",
      "Menu Items: add dishes with prices, categories and photos, and switch items on or off.",
      "Orders: new orders appear here with a badge; update their status as you prepare and serve them.",
      "Promotions: create a percentage or fixed discount on chosen items, for everyone or one customer group, with an expiry date. Customers see it on the menu. Offers attached to campaigns also appear here, labelled 'Campaign offer'.",
      "Feedback: customers rate their order. Ratings of 4–5 stars are invited to leave a Google review (add your link in Settings).",
      "AI Insights suggest what to promote based on your orders (Pro plan and above). Menu & Orders needs the Basic plan or higher.",
    ],
  },
  {
    icon: BarChart3,
    color: "bg-orange-50 text-orange-600",
    title: "Analytics",
    items: [
      "Traffic: visits and revenue for the last 30 days, campaign vs organic visits, and today's breakdown.",
      "Campaigns: sent vs delivered per campaign and a performance table. Aim for a delivery rate above 90%.",
      "Revenue: spending from orders placed through your digital menu, so no POS is needed (Pro plan and above).",
      "Promo ROI: how much your promotions earned compared with their discount (Pro plan and above).",
    ],
  },
  {
    icon: CreditCard,
    color: "bg-sky-50 text-sky-600",
    title: "Billing",
    items: [
      "Plans (first month free on every plan): Basic $20/month (250 customers, 2 campaigns/month, your whole menu on the QR menu) · Pro $40/month (500 customers, 4 campaigns, menu promotions, revenue analytics, AI insights, best time to send, Promo ROI, 2-week AI summary) · Premium $80/month (1,000 customers, 6 campaigns, priority support). Need more? Contact ElevateAI for a custom plan. Optional one-time setup by ElevateAI: $25 Uganda / $50 Zambia.",
      "Prices are shown in your local currency at today's exchange rate.",
      "Zambia pays by Airtel Money; Uganda pays by MTN Mobile Money. Billing shows the exact number and amount.",
      "After paying, enter the transaction ID from your SMS. Your plan activates once our team confirms the payment.",
    ],
  },
  {
    icon: Settings,
    color: "bg-slate-100 text-slate-600",
    title: "Settings",
    items: [
      "Logo and Country & Currency. Changing your country also updates your currency, timezone and phone code.",
      "Check-in QR code to print, plus an optional Location Lock so customers can only check in when they're at the restaurant.",
      "WhatsApp setup guide and credentials: everything needed to send campaigns from your own number.",
      "Notifications: choose email and/or WhatsApp alerts for check-ins and milestones.",
      "Google Review link, shown to customers who rate their order 4–5 stars, and Security (change your password).",
    ],
  },
];

const faqs = [
  {
    question: "How does customer segmentation work?",
    answer:
      "Groups are calculated automatically from visit history. New = 1 visit. Returning = 2–4 visits. Loyal = 5 or more visits. Inactive = no visit in the last 30 days (this overrides the others). Groups update whenever a visit is recorded.",
  },
  {
    question: "How do I add customers?",
    answer:
      "Two ways. QR check-in: print your QR code from Settings; customers scan it, enter their name and number, and are registered with their first visit. Manually: on the Customers page tap Add Customer, enter their name and WhatsApp number, and tick 'Visiting today' to record a visit. Only tick the WhatsApp consent box if the customer agreed.",
  },
  {
    question: "What is the QR check-in and how does it work?",
    answer:
      "It's a simple web page unique to your restaurant. When a customer scans the QR code they enter their name and phone number, Elevate registers them (or records a new visit if they're returning), and then shows them your digital menu. Each customer's visit counts once per day; scanning again the same day just reopens the menu. Turn on Location Lock in Settings to accept check-ins only at the restaurant.",
  },
  {
    question: "Why are fewer customers in my campaign audience than in my customer list?",
    answer:
      "Campaigns only go to customers who agreed to receive WhatsApp messages. After checking in by QR, customers confirm by tapping 'Get offers on WhatsApp' and pressing Send (this proves the number is theirs). Customers you add yourself are included only if you ticked the consent box. Anyone who replies STOP is removed.",
  },
  {
    question: "What WhatsApp credentials do I need and where do I find them?",
    answer:
      "Go to Settings → WhatsApp setup guide. It shows you visually where to find (1) your Phone Number ID and (2) WhatsApp Business Account ID on your Meta app's WhatsApp → API Setup page, how to create (3) a permanent access token (never the temporary 24-hour one), and (4) the name of your approved message template.",
  },
  {
    question: "Why is my campaign not sending?",
    answer:
      "Check: (1) the WhatsApp checklist in Settings shows 5/5. (2) Your template is Approved in WhatsApp Manager and its language is plain 'English'. (3) A payment card is added in WhatsApp Manager. (4) You haven't reached your plan's campaign limit for the month. The campaign list shows how many messages failed.",
  },
  {
    question: "Do I write the customer's name in my campaign message?",
    answer:
      "No need. Your approved template already greets each customer by name and includes your restaurant name. Just write the offer, e.g. 'Enjoy 20% off any main meal this weekend!'. If you do type {{customer_name}} or {{restaurant_name}}, they're filled in automatically.",
  },
  {
    question: "Why do customers need to confirm on WhatsApp?",
    answer:
      "So nobody can sign up someone else's number. Messaging people who never agreed gets businesses reported, and Meta can then limit or ban your WhatsApp number. After checking in (and on the menu, if they skipped it) customers tap 'Get offers on WhatsApp' and press Send, and Elevate replies to confirm. They can reply STOP at any time (and START to rejoin). This needs the App Secret added in Settings.",
  },
  {
    question: "How do campaign discounts work on the menu?",
    answer:
      "When you build a campaign, tick 'Add a menu offer'. Elevate picks up the discount and the dishes from your message (you can change them). When the campaign is sent, the offer goes live automatically. Only customers who received that campaign see the discounted prices on the menu, and the discount is applied to their order total. It stops when the campaign duration ends. Your other menu promotions keep working as before for the customer groups you chose.",
  },
  {
    question: "What does 'Returned' mean on a campaign?",
    answer:
      "It's the number of customers who received the campaign and then checked in again before the campaign duration ended (Step 4). It's the best measure of whether a campaign brought people back.",
  },
  {
    question: "What do the plans include?",
    answer:
      "Every plan starts with 1 month free. Basic ($20/month): up to 250 customers, 2 campaigns a month, QR check-in, QR menu ordering (whole menu), WhatsApp and email campaigns, campaign offers, Google review prompt, dashboard and segments. Pro ($40/month): 500 customers, 4 campaigns, menu promotions, revenue analytics, Promo ROI, AI food insights, best time to send and a 2-week AI summary. Premium ($80/month): 1,000 customers, 6 campaigns and priority support. Customer referrals (Pro and Premium): every customer gets an invite link after checking in and on the menu; a new friend who checks in through it gets your welcome discount on their first order, and the customer who invited them gets your thank-you reward once the friend\'s order is marked Completed. You set both percentages on the Referrals page. Only new phone numbers count, nobody can invite themselves, and each customer can earn at most 3 rewards a month. Staff portal: add staff on the Staff page (Basic 5, Pro 10, Premium 15). They sign in at your staff link with their phone and the temporary PIN you give them, then choose their own private PIN (so only they can act under their name). They can see new orders with a sound, confirm them, mark them paid and done (choosing cash, MTN, Airtel, card or other), cancel with a reason, mark dishes sold out for today and see live offers — never your revenue, customers, campaigns or settings. Managers also see today's cash-up by payment method and every cancellation, and can edit dish names and prices. Whoever confirms an order serves that table until it's paid: other staff can see it but can't complete or cancel it, while managers can act on any table, assign new orders straight to a staff member, and hand a table in progress over to someone else (for example at the end of a shift). Every order shows who confirmed, completed or cancelled it, and the cash-up shows each staff member's confirmed, completed and cancelled orders and how much they collected by payment method. Five wrong PINs lock that login for 15 minutes; use New PIN to unlock (it gives them a new temporary PIN). Basic can send campaigns to all customers or inactive customers (30–59 days away) (Win back, Promotion, Announcement). Pro adds loyal, returning and inactive 60–89 days plus Reward and Bring-a-friend campaigns. Premium adds lost customers (90+ days), birthdays, top referrers and custom groups, plus Happy Hour (discount only during set days and hours), Flash Sale (1–48 hours, countdown on the menu, one discounted order per customer) and Custom campaigns. Normal campaigns run at least 3 days (short sales are Flash Sales). Offers never stack — each dish gets only the best single price — only one flash sale can run at a time, and happy hours can't overlap. The inactive groups don't overlap, so nobody gets the same win-back message twice. Menu promotions (always-on discounts) work on every plan. Combo deals & family packages: Basic 2 live, Pro 10 plus lunch combos with set days and hours, Premium unlimited. Holiday & seasonal promotions (scheduled offers with a menu banner and a holiday calendar) and the Holiday campaign type are on Pro and Premium. Customer numbers are how many people receive your campaigns — guests can always check in and order, even above the limit. If you need more than your plan allows, contact ElevateAI. Optional: ElevateAI can connect your WhatsApp and email for you for a one-time $25 (Uganda) or $50 (Zambia). WhatsApp message charges are billed by Meta to your own account.",
  },
  {
    question: "How do I pay for my plan?",
    answer:
      "Go to Billing and choose a plan. You'll see the amount in your local currency and the number to pay: Airtel Money in Zambia or MTN Mobile Money in Uganda. Send the payment, then enter the transaction ID from your SMS. Your plan is activated once our team confirms it.",
  },
  {
    question: "Can I have multiple staff members log in?",
    answer:
      "Not yet. Each restaurant currently has one owner account. If you need team access, contact support and we'll discuss options.",
  },
  {
    question: "Is my customer data secure?",
    answer:
      "Yes. Your data is stored with row-level security, so each restaurant can only see its own data, and all connections are encrypted. Your WhatsApp access token is only used to send your campaigns.",
  },
];

const troubleshooting = [
  {
    problem: "Dashboard shows no data",
    fix: "You need at least one customer with a recorded visit. Add a customer with 'Visiting today' ticked, or check in with your own QR code. If it's still blank, sign out and back in.",
  },
  {
    problem: "A customer I added shows as Inactive",
    fix: "They were added without a visit. Customers with no visit in the last 30 days count as Inactive. They'll move to New the next time they check in.",
  },
  {
    problem: "\"Already a customer\" when adding someone",
    fix: "That WhatsApp number is already registered at your restaurant. Search for it on the Customers page instead of adding it again.",
  },
  {
    problem: "Customers don't see the 'Get offers on WhatsApp' button",
    fix: "Complete the WhatsApp setup in Settings, including the App Secret (guide step 9) and the webhook subscribed to 'messages'. The button only appears when all of these are saved.",
  },
  {
    problem: "Profile picture not uploading",
    fix: "Use an image file (JPEG, PNG, GIF or WebP) under 5 MB. If it still fails, contact support.",
  },
  {
    problem: "WhatsApp messages not delivering",
    fix: "Check that: (1) the template name in Settings exactly matches the approved template (it's case-sensitive); (2) you used a permanent access token, not the temporary one; (3) the customer's number has the right country code (+260 Zambia, +256 Uganda). Local numbers like 0772… are converted automatically.",
  },
  {
    problem: "Can't open Menu, Revenue or AI features",
    fix: "These depend on your plan: Menu & Orders needs Basic; Revenue, Promo ROI and AI features need Pro. Upgrade in Billing.",
  },
];

export default async function HelpPage() {
  const restaurant = (await getCurrentRestaurant())!;
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  return (
    <>
      <Header
        title="Help Center"
        restaurantName={restaurant.name}
        userEmail={user?.email}
        restaurantId={restaurant.id}
        logoUrl={restaurant.logo_url}
      />

      <div className="p-4 md:p-6 max-w-4xl space-y-6 md:space-y-8">

        {/* Hero */}
        <div className="bg-gradient-to-br from-blue-600 to-blue-800 rounded-2xl p-8 text-white">
          <div className="flex items-center gap-3 mb-3">
            <BookOpen className="w-6 h-6 text-blue-200" />
            <span className="text-blue-200 text-sm font-medium uppercase tracking-wider">Elevate CRM Help Center</span>
          </div>
          <h2 className="text-2xl font-bold mb-2">How can we help you?</h2>
          <p className="text-blue-100 text-sm max-w-lg">
            Everything you need to get the most out of Elevate CRM — from setting up WhatsApp to understanding your customer segments.
          </p>
        </div>

        {/* Getting Started */}
        <section>
          <h3 className="text-lg font-semibold text-slate-800 mb-4 flex items-center gap-2">
            <Zap className="w-5 h-5 text-blue-600" /> Getting Started
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {gettingStarted.map((item) => (
              <Card key={item.step} className="p-5 bg-white hover:shadow-sm transition-shadow">
                <div className="flex items-start gap-3">
                  <div className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    {item.step}
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-semibold text-slate-800 mb-1">{item.title}</p>
                    <p className="text-xs text-slate-500 leading-relaxed mb-3">{item.description}</p>
                    <Link
                      href={item.href}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                    >
                      {item.cta} <ArrowRight className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </section>

        {/* Feature Guides */}
        <section>
          <h3 className="text-lg font-semibold text-slate-800 mb-4 flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-blue-600" /> Feature Guides
          </h3>
          <div className="space-y-4">
            {featureGuides.map((guide) => {
              const Icon = guide.icon;
              return (
                <Card key={guide.title} className="p-5 bg-white">
                  <div className="flex items-center gap-3 mb-4">
                    <div className={`p-2 rounded-lg ${guide.color}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <h4 className="font-semibold text-slate-800">{guide.title}</h4>
                  </div>
                  <ul className="space-y-2">
                    {guide.items.map((item, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-slate-600">
                        <CheckCircle2 className="w-4 h-4 text-green-500 shrink-0 mt-0.5" />
                        {item}
                      </li>
                    ))}
                  </ul>
                </Card>
              );
            })}
          </div>
        </section>

        {/* Troubleshooting */}
        <section>
          <h3 className="text-lg font-semibold text-slate-800 mb-4 flex items-center gap-2">
            <QrCode className="w-5 h-5 text-blue-600" /> Troubleshooting
          </h3>
          <Card className="p-5 bg-white divide-y divide-slate-100">
            {troubleshooting.map((item, i) => (
              <div key={i} className="py-4 first:pt-0 last:pb-0">
                <p className="text-sm font-semibold text-slate-800 mb-1">{item.problem}</p>
                <p className="text-sm text-slate-600 leading-relaxed">{item.fix}</p>
              </div>
            ))}
          </Card>
        </section>

        {/* FAQ */}
        <section>
          <h3 className="text-lg font-semibold text-slate-800 mb-4 flex items-center gap-2">
            <MessageCircle className="w-5 h-5 text-blue-600" /> Frequently Asked Questions
          </h3>
          <Card className="p-5 bg-white">
            <FAQAccordion items={faqs} />
          </Card>
        </section>

        {/* Contact Support */}
        <section>
          <Card className="p-6 bg-white">
            <div className="flex items-start gap-4">
              <div className="bg-blue-50 p-3 rounded-lg shrink-0">
                <Mail className="w-5 h-5 text-blue-600" />
              </div>
              <div className="flex-1">
                <h3 className="font-semibold text-slate-800">Still need help?</h3>
                <p className="text-sm text-slate-500 mt-1 mb-4">
                  Our support team typically responds within 24 hours on business days.
                </p>
                <div className="space-y-3">
                  <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg">
                    <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                    <div>
                      <p className="text-xs text-slate-400 leading-none mb-0.5">Email us at</p>
                      <p className="text-sm font-semibold text-slate-800 select-all">{SUPPORT_EMAIL}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <a
                      href={`https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(`Hi, I need help with Elevate CRM. Restaurant: ${restaurant.name}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
                    >
                      <ExternalLink className="w-4 h-4" />
                      Chat on WhatsApp
                    </a>
                    <span className="text-sm text-slate-500">+260 966 468 562</span>
                  </div>
                </div>
                <p className="text-xs text-slate-400 mt-3">Response time: within 24 hours on business days</p>
              </div>
            </div>
          </Card>
        </section>

      </div>
    </>
  );
}

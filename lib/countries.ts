// Countries Elevate CRM operates in. Safe to import on client and server.

export type CountryCode = "ZM" | "UG";
export type CurrencyCode = "ZMW" | "UGX";

export interface CountryConfig {
  code: CountryCode;
  name: string;
  currency: CurrencyCode;
  timezone: string;
  phonePrefix: string;
  phoneExample: string;
  paymentProvider: string;   // what the customer pays with
  paymentMethod: string;     // stored on the payment record
  paymentNumber: string;
  // Used only if the live exchange-rate feed is unreachable.
  fallbackUsdRate: number;
}

export const COUNTRIES: Record<CountryCode, CountryConfig> = {
  ZM: {
    code: "ZM",
    name: "Zambia",
    currency: "ZMW",
    timezone: "Africa/Lusaka",
    phonePrefix: "+260",
    phoneExample: "+260971234567",
    paymentProvider: "Airtel Money",
    paymentMethod: "mobilemoney_airtel",
    paymentNumber: process.env.NEXT_PUBLIC_AIRTEL_PAYMENT_NUMBER ?? "+260978350824",
    fallbackUsdRate: 21.2,
  },
  UG: {
    code: "UG",
    name: "Uganda",
    currency: "UGX",
    timezone: "Africa/Kampala",
    phonePrefix: "+256",
    phoneExample: "+256701234567",
    paymentProvider: "MTN Mobile Money",
    paymentMethod: "mobilemoney_mtn",
    paymentNumber: process.env.NEXT_PUBLIC_MTN_PAYMENT_NUMBER_UG ?? process.env.NEXT_PUBLIC_AIRTEL_PAYMENT_NUMBER_UG ?? "+256770496984",
    fallbackUsdRate: 4170,
  },
};

export const COUNTRY_LIST = Object.values(COUNTRIES);

export function getCountry(code?: string | null): CountryConfig {
  return COUNTRIES[(code ?? "ZM").toUpperCase() as CountryCode] ?? COUNTRIES.ZM;
}

export function currencyFor(countryCode?: string | null): CurrencyCode {
  return getCountry(countryCode).currency;
}

// UGX has no cents in everyday use; ZMW shows 2 decimals.
export function formatMoney(amount: number | string | null | undefined, currency: string = "ZMW", opts?: { decimals?: number }): string {
  const n = Number(amount ?? 0);
  const decimals = opts?.decimals ?? (currency === "UGX" ? 0 : 2);
  return `${currency} ${n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

// Round a converted amount to something sensible to send by mobile money.
export function roundForPayment(amount: number, currency: string): number {
  if (currency === "UGX") return Math.ceil(amount / 100) * 100; // nearest UGX 100, rounded up
  return Math.ceil(amount * 100) / 100;
}

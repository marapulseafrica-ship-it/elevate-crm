import { getCountry, roundForPayment } from "@/lib/countries";

// Live USD exchange rates (updated daily by the provider, cached for 1 hour).
const FX_URL = "https://open.er-api.com/v6/latest/USD";

export interface UsdRate {
  currency: string;
  rate: number;          // local currency units per 1 USD
  updatedAt: string | null;
  live: boolean;
}

export async function getUsdRate(countryCode?: string | null): Promise<UsdRate> {
  const country = getCountry(countryCode);
  try {
    const res = await fetch(FX_URL, { next: { revalidate: 3600 } });
    if (!res.ok) throw new Error(`FX ${res.status}`);
    const data = await res.json();
    const rate = Number(data?.rates?.[country.currency]);
    if (data?.result !== "success" || !rate || !isFinite(rate)) throw new Error("FX bad payload");
    return { currency: country.currency, rate, updatedAt: data.time_last_update_utc ?? null, live: true };
  } catch (e) {
    console.error("Exchange rate fetch failed, using fallback:", e);
    return { currency: country.currency, rate: country.fallbackUsdRate, updatedAt: null, live: false };
  }
}

export async function convertUsd(amountUsd: number, countryCode?: string | null) {
  const fx = await getUsdRate(countryCode);
  return { ...fx, amount: roundForPayment(amountUsd * fx.rate, fx.currency) };
}

import { getCountry } from "@/lib/countries";

// Turn "0772 123 456" / "772123456" / "+256772123456" into E.164 using the restaurant's country.
export function normalisePhone(raw: string, countryCode?: string | null): string {
  let phone = raw.replace(/[\s\-().]/g, "");
  if (phone.startsWith("00")) phone = "+" + phone.slice(2);
  if (phone.startsWith("0")) phone = getCountry(countryCode).phonePrefix + phone.slice(1);
  // "772123456" — a local number typed without the leading 0 (9 digits or fewer)
  else if (!phone.startsWith("+") && /^\d{6,9}$/.test(phone)) phone = getCountry(countryCode).phonePrefix + phone;
  if (!phone.startsWith("+")) phone = "+" + phone;
  return phone;
}

export function isPlausiblePhone(e164: string): boolean {
  return /^\+\d{9,15}$/.test(e164);
}

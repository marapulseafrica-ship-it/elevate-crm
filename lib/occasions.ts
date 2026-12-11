// Holidays & occasions restaurants can build seasonal promotions around (Zambia & Uganda).
// Moving dates (Easter, Mother's Day, Heroes Day…) are calculated for each year.

export interface Occasion { id: string; name: string; emoji: string; date: Date; days: number }

function easterSunday(y: number) {
  // Anonymous Gregorian algorithm
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
}
// nth weekday (0=Sun) of a month; n=1 first
function nthWeekday(y: number, month: number, weekday: number, n: number) {
  const first = new Date(y, month, 1);
  const offset = (weekday - first.getDay() + 7) % 7;
  return new Date(y, month, 1 + offset + (n - 1) * 7);
}
const d = (y: number, m: number, day: number) => new Date(y, m - 1, day);
const addDays = (dt: Date, n: number) => new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + n);

function forYear(y: number, country: string): Occasion[] {
  const easter = easterSunday(y);
  const common: Occasion[] = [
    { id: "new_year", name: "New Year", emoji: "🎆", date: d(y, 1, 1), days: 1 },
    { id: "valentines", name: "Valentine's Day", emoji: "❤️", date: d(y, 2, 14), days: 1 },
    { id: "womens_day", name: "International Women's Day", emoji: "👩", date: d(y, 3, 8), days: 1 },
    { id: "easter", name: "Easter weekend", emoji: "🐣", date: addDays(easter, -2), days: 4 },
    { id: "labour_day", name: "Labour Day", emoji: "🛠️", date: d(y, 5, 1), days: 1 },
    { id: "mothers_day", name: "Mother's Day", emoji: "💐", date: nthWeekday(y, 4, 0, 2), days: 1 },
    { id: "fathers_day", name: "Father's Day", emoji: "👔", date: nthWeekday(y, 5, 0, 3), days: 1 },
    { id: "christmas", name: "Christmas", emoji: "🎄", date: d(y, 12, 24), days: 3 },
    { id: "new_years_eve", name: "New Year's Eve", emoji: "🥂", date: d(y, 12, 31), days: 1 },
  ];
  const zm: Occasion[] = [
    { id: "youth_day_zm", name: "Youth Day", emoji: "🎉", date: d(y, 3, 12), days: 1 },
    { id: "africa_day", name: "Africa Day", emoji: "🌍", date: d(y, 5, 25), days: 1 },
    { id: "heroes_unity_zm", name: "Heroes & Unity Days", emoji: "🇿🇲", date: nthWeekday(y, 6, 1, 1), days: 2 },
    { id: "farmers_day_zm", name: "Farmers' Day", emoji: "🌽", date: nthWeekday(y, 7, 1, 1), days: 1 },
    { id: "independence_zm", name: "Independence Day", emoji: "🇿🇲", date: d(y, 10, 24), days: 1 },
  ];
  const ug: Occasion[] = [
    { id: "liberation_ug", name: "Liberation Day", emoji: "🇺🇬", date: d(y, 1, 26), days: 1 },
    { id: "martyrs_day", name: "Martyrs' Day", emoji: "🕊️", date: d(y, 6, 3), days: 1 },
    { id: "heroes_ug", name: "Heroes' Day", emoji: "🇺🇬", date: d(y, 6, 9), days: 1 },
    { id: "independence_ug", name: "Independence Day", emoji: "🇺🇬", date: d(y, 10, 9), days: 1 },
  ];
  return [...common, ...(country === "UG" ? ug : zm)];
}

// Next occasions from today (looks ahead ~4 months)
export function upcomingOccasions(country?: string | null, from = new Date(), limit = 6): Occasion[] {
  const c = (country ?? "ZM").toUpperCase();
  const today = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const all = [...forYear(today.getFullYear(), c), ...forYear(today.getFullYear() + 1, c)]
    .filter((o) => addDays(o.date, o.days) > today)
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  return all.slice(0, limit);
}

export const OCCASION_EMOJI: Record<string, string> = Object.fromEntries(
  forYear(2026, "ZM").concat(forYear(2026, "UG")).map((o) => [o.id, o.emoji])
);
export function occasionEmoji(id?: string | null) { return (id && OCCASION_EMOJI[id]) || "🎉"; }

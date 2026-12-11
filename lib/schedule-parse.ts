// Reads days, hours and sale length from a campaign message, e.g.
// "Saturday & Sunday 3–5pm", "Mon to Fri 15:00-17:00", "weekdays", "today only", "for the next 3 hours".

const DAY_WORDS: [RegExp, number][] = [
  [/\bsun(day)?s?\b/, 0], [/\bmon(day)?s?\b/, 1], [/\btue(s|sday)?s?\b/, 2], [/\bwed(nesday)?s?\b/, 3],
  [/\bthu(r|rs|rsday)?s?\b/, 4], [/\bfri(day)?s?\b/, 5], [/\bsat(urday)?s?\b/, 6],
];
const DAY_ALT = "sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?";
const dayIndex = (w: string) => DAY_WORDS.find(([re]) => re.test(w))?.[1] ?? -1;

export function parseDays(text: string): number[] | null {
  const t = text.toLowerCase();
  if (/\b(every ?day|daily|7 days a week|all week)\b/.test(t)) return [0, 1, 2, 3, 4, 5, 6];
  const days = new Set<number>();
  if (/\bweekdays?\b/.test(t)) [1, 2, 3, 4, 5].forEach((d) => days.add(d));
  if (/\bweekends?\b/.test(t)) [0, 6].forEach((d) => days.add(d));
  // Ranges: "monday to friday", "mon-fri", "monday through thursday"
  const rangeRe = new RegExp(`\\b(${DAY_ALT})s?\\s*(?:to|-|–|—|through|till|until)\\s*(${DAY_ALT})s?\\b`, "g");
  let m: RegExpExecArray | null;
  let rest = t;
  while ((m = rangeRe.exec(t))) {
    const a = dayIndex(m[1]), b = dayIndex(m[2]);
    if (a >= 0 && b >= 0) { for (let d = a; ; d = (d + 1) % 7) { days.add(d); if (d === b) break; } }
    rest = rest.replace(m[0], " ");
  }
  // Single days: "saturday and sunday", "on friday"
  for (const [re, d] of DAY_WORDS) if (re.test(rest)) days.add(d);
  return days.size ? Array.from(days).sort() : null;
}

function to24(h: number, m: number, ampm?: string) {
  if (ampm === "pm" && h < 12) h += 12;
  if (ampm === "am" && h === 12) h = 0;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

// "3pm-5pm", "3–5pm", "15:00 to 17:00", "between 3 and 5 pm", "from 4:30pm till 6"
export function parseHours(text: string): { start: string; end: string } | null {
  const t = text.toLowerCase().replace(/\s+/g, " ");
  const re = /(?:from |between )?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*(?:to|-|–|—|and|till|until)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|hrs|h)?/;
  const m = re.exec(t);
  if (!m) return null;
  let h1 = Number(m[1]), h2 = Number(m[4]);
  const m1 = Number(m[2] ?? 0), m2 = Number(m[5] ?? 0);
  if (h1 > 23 || h2 > 23 || m1 > 59 || m2 > 59) return null;
  const ap2 = m[6] === "am" || m[6] === "pm" ? m[6] : undefined;
  const ap1 = m[3] ?? (ap2 && h1 <= 12 ? (ap2 === "pm" && h1 > h2 ? "am" : ap2) : undefined);
  // Bare numbers like "3 to 5" with no am/pm and no colon aren't clearly times
  if (!m[3] && !ap2 && !m[2] && !m[5] && h1 <= 12 && h2 <= 12 && !/hrs|h/.test(m[6] ?? "")) return null;
  const start = to24(h1, m1, ap1), end = to24(h2, m2, ap2);
  return start < end ? { start, end } : null;
}

// Flash sale length in hours: "for 3 hours", "next 2 hours", "today only" (until 22:00 on the send day)
export function parseFlashHours(text: string, sendAt: Date): number | null {
  const t = text.toLowerCase();
  const m = /(?:for|next|only|just)\s*(?:the\s*)?(?:next\s*)?(\d{1,2})\s*(?:hours?|hrs?)\b/.exec(t) ?? /(\d{1,2})\s*-?\s*hours? only\b/.exec(t);
  if (m) { const h = Number(m[1]); return h >= 1 && h <= 48 ? h : null; }
  if (/\b(today only|only today|ends tonight|until tonight|today until close)\b/.test(t)) {
    const end = new Date(sendAt); end.setHours(22, 0, 0, 0);
    const h = Math.round((end.getTime() - sendAt.getTime()) / 3600000);
    return Math.max(1, Math.min(24, h));
  }
  return null;
}

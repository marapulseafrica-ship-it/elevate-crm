import { describe, it, expect } from "vitest";
import { parseDays, parseHours, parseFlashHours } from "@/lib/schedule-parse";

describe("reading days and times from a message", () => {
  it.each([
    ["Saturday and Sunday 3pm-5pm", [0, 6], { start: "15:00", end: "17:00" }],
    ["Mon to Fri 15:00-17:00", [1, 2, 3, 4, 5], { start: "15:00", end: "17:00" }],
    ["Weekdays from 4:30pm till 6pm", [1, 2, 3, 4, 5], { start: "16:30", end: "18:00" }],
    ["Weekend 2–4pm", [0, 6], { start: "14:00", end: "16:00" }],
    ["tue-thu 11am-1pm", [2, 3, 4], { start: "11:00", end: "13:00" }],
    ["Friday only 6pm to 8pm", [5], { start: "18:00", end: "20:00" }],
  ])("%s", (text, days, hours) => {
    expect(parseDays(text)).toEqual(days);
    expect(parseHours(text)).toEqual(hours);
  });
  it("unclear wording changes nothing", () => {
    expect(parseDays("Come for lunch 12 to 2")).toBeNull();
    expect(parseHours("Come for lunch 12 to 2")).toBeNull();
  });
  it("flash sale length", () => {
    const at10 = new Date(2026, 11, 11, 10, 0);
    expect(parseFlashHours("for the next 3 hours", at10)).toBe(3);
    expect(parseFlashHours("Today only!", at10)).toBe(12);
    expect(parseFlashHours("this week", at10)).toBeNull();
  });
});

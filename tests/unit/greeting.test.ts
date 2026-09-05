import { describe, expect, it } from "vitest";
import { getGreetingPeriod, getGreetingText, getTimeBasedGreeting } from "@/lib/time/greeting";

describe("getGreetingPeriod", () => {
  it.each([
    [0, "night"],
    [4, "night"],
    [5, "morning"],
    [11, "morning"],
    [12, "afternoon"],
    [16, "afternoon"],
    [17, "evening"],
    [20, "evening"],
    [21, "night"],
    [23, "night"],
  ] as const)("maps %s:00 to %s", (hour, period) => {
    expect(getGreetingPeriod(hour)).toBe(period);
  });
});

describe("getTimeBasedGreeting", () => {
  it.each([
    ["2026-01-01T04:59:00Z", "night"],
    ["2026-01-01T05:00:00Z", "morning"],
    ["2026-01-01T11:59:00Z", "morning"],
    ["2026-01-01T12:00:00Z", "afternoon"],
    ["2026-01-01T16:59:00Z", "afternoon"],
    ["2026-01-01T17:00:00Z", "evening"],
    ["2026-01-01T20:59:00Z", "evening"],
    ["2026-01-01T21:00:00Z", "night"],
    ["2026-01-01T23:59:00Z", "night"],
  ] as const)("handles UTC boundary %s", (date, period) => {
    expect(getTimeBasedGreeting(new Date(date), "UTC", "Sushant")).toBe(`${period === "morning" ? "Good morning" : period === "afternoon" ? "Good afternoon" : period === "evening" ? "Good evening" : "Good night"}, Sushant`);
  });

  it("uses the supplied IANA timezone for the same instant", () => {
    const instant = new Date("2026-01-01T12:00:00Z");

    expect(getTimeBasedGreeting(instant, "Asia/Kolkata", "Sushant")).toBe("Good evening, Sushant");
    expect(getTimeBasedGreeting(instant, "America/New_York", "Sushant")).toBe("Good morning, Sushant");
    expect(getTimeBasedGreeting(instant, "Europe/London", "Sushant")).toBe("Good afternoon, Sushant");
    expect(getTimeBasedGreeting(instant, "Asia/Tokyo", "Sushant")).toBe("Good night, Sushant");
    expect(getTimeBasedGreeting(instant, "Australia/Sydney", "Sushant")).toBe("Good night, Sushant");
  });

  it("uses timezone database rules for daylight-saving time", () => {
    expect(getTimeBasedGreeting(new Date("2026-07-01T16:00:00Z"), "America/New_York", "Sushant")).toBe("Good afternoon, Sushant");
    expect(getTimeBasedGreeting(new Date("2026-01-01T16:00:00Z"), "America/New_York", "Sushant")).toBe("Good morning, Sushant");
  });

  it("falls back to a name-free greeting when no usable name exists", () => {
    expect(getGreetingText("morning", null)).toBe("Good morning");
    expect(getGreetingText("night", "Surface user")).toBe("Good night");
  });
});

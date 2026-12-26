import { describe, expect, it } from "vitest";
import { addisIso, addisParts, nextHour, splitLength, timeLeft } from "./ads";

describe("ad lengths", () => {
  it("are shown in the biggest whole unit", () => {
    expect(splitLength(1440)).toEqual({ n: 1, unit: "days" });
    expect(splitLength(30 * 1440)).toEqual({ n: 30, unit: "days" });
    expect(splitLength(360)).toEqual({ n: 6, unit: "hours" });
    expect(splitLength(90)).toEqual({ n: 90, unit: "minutes" });
    expect(splitLength(45)).toEqual({ n: 45, unit: "minutes" });
  });
});

describe("ad start times", () => {
  it("read the date and time boxes as Addis Ababa time", () => {
    expect(addisIso("2027-01-01", "18:00")).toBe("2027-01-01T15:00:00.000Z");
    // Just after midnight in Addis is still the day before in UTC.
    expect(addisIso("2027-01-01", "01:30")).toBe("2026-12-31T22:30:00.000Z");
    expect(addisIso("", "18:00")).toBeNull();
    expect(addisIso("2027-01-01", "")).toBeNull();
    expect(addisIso("2027-02-30", "18:00")).toBeNull();
    expect(addisIso("2027-01-01", "25:00")).toBeNull();
  });
  it("fill the boxes back from a moment, the same way", () => {
    expect(addisParts("2026-12-31T22:30:00.000Z")).toEqual({ date: "2027-01-01", time: "01:30" });
    const back = addisParts(addisIso("2027-03-05", "09:15")!);
    expect(back).toEqual({ date: "2027-03-05", time: "09:15" });
  });
  it("offer the next whole hour at least half an hour away", () => {
    const at = Date.parse("2026-12-26T10:40:00Z");
    expect(nextHour(at).toISOString()).toBe("2026-12-26T12:00:00.000Z");
    expect(nextHour(Date.parse("2026-12-26T10:20:00Z")).toISOString()).toBe("2026-12-26T11:00:00.000Z");
  });
});

describe("time left on an ad", () => {
  it("is split into days, hours and minutes, never below a minute", () => {
    const now = Date.parse("2026-12-27T15:00:00Z");
    expect(timeLeft("2026-12-29T19:00:00Z", now)).toEqual({ d: 2, h: 4, m: 0 });
    expect(timeLeft("2026-12-27T15:25:00Z", now)).toEqual({ d: 0, h: 0, m: 25 });
    expect(timeLeft("2026-12-27T14:00:00Z", now)).toEqual({ d: 0, h: 0, m: 1 });
  });
});

import { describe, expect, it } from "vitest";
import { countdown, leftWords, soonAt } from "./clock";

describe("time left", () => {
  it("ticks in the last day and uses words above it", () => {
    expect(countdown(6130_000)).toBe("01:42:10");
    expect(countdown(494_000)).toBe("08:14");
    expect(countdown(-5)).toBe("00:00");
    expect(countdown(25 * 3600_000)).toBe("1 day");
    expect(leftWords(22.5 * 3600_000)).toBe("22 hours");
    expect(leftWords(10_000)).toBe("1 minute");
  });
  it("names today and tomorrow by the day in Addis Ababa", () => {
    const now = Date.parse("2027-01-02T21:30:00Z"); // 3 January, 00:30 there
    expect(soonAt("2027-01-03T17:00:00Z", now)).toBe("today, 20:00");
    expect(soonAt("2027-01-03T21:10:00Z", now)).toBe("tomorrow, 00:10");
    expect(soonAt("2027-01-06T17:00:00Z", now)).toBe("6 Jan, 20:00");
  });
});

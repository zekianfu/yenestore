import { describe, expect, it } from "vitest";
import { addisToday, dayLabel, presetOf, presetRange } from "./report-dates";

// 21:30 UTC on 31 Dec is already 00:30 on 1 Jan in Addis Ababa.
const NEW_YEAR = new Date("2026-12-31T21:30:00Z");
const MID = new Date("2026-03-10T09:00:00Z");

describe("report dates", () => {
  it("uses the Addis Ababa day", () => {
    expect(addisToday(NEW_YEAR)).toBe("2027-01-01");
    expect(addisToday(new Date("2026-12-31T20:59:00Z"))).toBe("2026-12-31");
  });

  it("makes the ready choices", () => {
    expect(presetRange("today", MID)).toEqual({ from: "2026-03-10", to: "2026-03-10" });
    expect(presetRange("week", MID)).toEqual({ from: "2026-03-04", to: "2026-03-10" });
    expect(presetRange("month", MID)).toEqual({ from: "2026-03-01", to: "2026-03-10" });
    expect(presetRange("lastMonth", MID)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(presetRange("lastMonth", NEW_YEAR)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });

  it("knows which choice a range is", () => {
    expect(presetOf({ from: "2026-03-01", to: "2026-03-10" }, MID)).toBe("month");
    expect(presetOf({ from: "2026-03-02", to: "2026-03-10" }, MID)).toBeNull();
  });

  it("writes short dates", () => {
    expect(dayLabel("2026-12-05")).toBe("5 Dec");
    expect(dayLabel("2026-12-01", "month")).toBe("Dec 2026");
  });
});

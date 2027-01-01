import { describe, expect, it } from "vitest";
import { changePct, daysBetween, daysFrom, kept } from "./owner";

describe("owner money helpers", () => {
  it("compares only with something above zero", () => {
    expect(changePct(125, 100)).toBe(25);
    expect(changePct(50, 100)).toBe(-50);
    expect(changePct(10, 0)).toBeNull();
    expect(changePct(10, -5)).toBeNull();
    expect(changePct(10, undefined)).toBeNull();
  });
  it("knows what is kept, also when an item sells under its cost", () => {
    expect(kept(80_000, 42_000)).toEqual({ santim: 38_000, pct: 48 });
    expect(kept(100, 150)).toEqual({ santim: -50, pct: -50 });
  });
  it("counts days over a month's end", () => {
    expect(daysFrom("2027-01-30", 7)).toBe("2027-02-06");
    expect(daysBetween("2026-12-30", "2027-01-04")).toBe(5);
  });
});

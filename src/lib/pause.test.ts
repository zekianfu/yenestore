import { describe, expect, it } from "vitest";
import { addisDay, dayOf, pauseRange, untilFor } from "./pause";

describe("pause dates (Addis time)", () => {
  it("a moment late in the UTC evening is already the next day in Addis", () => {
    expect(addisDay(Date.parse("2026-12-27T21:30:00Z"))).toBe("2026-12-28");
    expect(addisDay(Date.parse("2026-12-27T20:59:00Z"))).toBe("2026-12-27");
  });

  it("the day sent and the day shown are the same day", () => {
    const until = untilFor("2026-12-28")!;
    expect(until).toBe("2026-12-28T00:00:00+03:00");
    expect(dayOf(until)).toBe("2026-12-28");
    expect(dayOf(new Date(until).toISOString())).toBe("2026-12-28");
  });

  it("no day means until the owner opens the shop", () => {
    expect(untilFor("")).toBeNull();
  });

  it("offers tomorrow up to 89 days ahead, inside the server's 90 days", () => {
    const now = Date.parse("2026-12-25T09:00:00Z");
    const { min, max } = pauseRange(now);
    expect(min).toBe("2026-12-26");
    expect(max).toBe("2027-03-24");
    expect(new Date(untilFor(max)!).getTime()).toBeLessThan(now + 90 * 86_400_000);
    expect(new Date(untilFor(min)!).getTime()).toBeGreaterThan(now);
  });

  it("just before midnight in Addis, the first day is far enough ahead for the server", () => {
    // 23:55 on 25 Dec in Addis: tomorrow starts in 5 minutes, and the server asks for 10.
    const now = Date.parse("2026-12-25T20:55:00Z");
    const { min } = pauseRange(now);
    expect(min).toBe("2026-12-27");
    expect(new Date(untilFor(min)!).getTime()).toBeGreaterThan(now + 10 * 60_000);
    // 23:49: tomorrow is still 11 minutes away.
    expect(pauseRange(Date.parse("2026-12-25T20:49:00Z")).min).toBe("2026-12-26");
  });
});

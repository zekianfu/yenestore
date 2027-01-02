import { describe, expect, it } from "vitest";
import { stepAt } from "./deals";

describe("stepAt: the step a number of pieces reaches", () => {
  const steps = [
    { qty: 10, offSantim: 15_000 },
    { qty: 50, offSantim: 30_000 },
  ];
  it("none before the first, then the biggest one reached", () => {
    expect(stepAt(steps, 9)).toBeNull();
    expect(stepAt(steps, 10)?.qty).toBe(10);
    expect(stepAt(steps, 49)?.qty).toBe(10);
    expect(stepAt(steps, 500)?.qty).toBe(50);
  });
});

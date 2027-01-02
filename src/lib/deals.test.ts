import { describe, expect, it } from "vitest";
import { stepAt, stepsAt } from "./deals";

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

describe("stepsAt: the steps a version can have at its price", () => {
  it("leaves out a step that would cost less than one birr", () => {
    const steps = [
      { qty: 10, offSantim: 10_000 },
      { qty: 50, offSantim: 90_000 },
    ];
    expect(stepsAt(steps, 100_000)).toEqual(steps);
    expect(stepsAt(steps, 90_050).map((s) => s.qty)).toEqual([10]);
    expect(stepsAt(steps, 5_000)).toEqual([]);
  });
});

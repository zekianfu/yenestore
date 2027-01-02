import { describe, expect, it } from "vitest";
import { bidChoices, coveredBy, depositFor, depositToPay, flagName } from "./auctions";

describe("amounts to tap", () => {
  it("offers the next bid and two higher ones", () => {
    expect(bidChoices({ nextSantim: 2500000, stepSantim: 50000, buyNowSantim: null })).toEqual([
      2500000, 2550000, 2650000,
    ]);
  });
  it("never offers a bid at or above the buy now price", () => {
    expect(bidChoices({ nextSantim: 2500000, stepSantim: 50000, buyNowSantim: 2550000 })).toEqual([2500000]);
  });
  it("names a warning it doesn't know", () => expect(flagName("odd_thing")).toBe("odd thing"));
});

describe("the deposit to bid", () => {
  it("is 5% of the highest bid, up to a whole birr", () => {
    expect(depositFor(3000000, 5)).toBe(150000);
    expect(depositFor(3001000, 5)).toBe(150100);
  });
  it("never says more can be bid than the server allows", () => {
    for (const santim of [1000, 150000, 150100, 99900, 12300])
      expect(depositFor(coveredBy(santim, 5), 5)).toBeLessThanOrEqual(santim);
    expect(coveredBy(150000, 5)).toBe(3000000);
    expect(coveredBy(150000, 0)).toBe(0);
  });
  it("asks only for what is missing, and at least ten birr", () => {
    expect(depositToPay(3000000, 5, 0)).toBe(150000);
    expect(depositToPay(3000000, 5, 25000)).toBe(125000);
    expect(depositToPay(3000000, 5, 149900)).toBe(1000);
    expect(depositToPay(3000000, 5, 150000)).toBe(0);
  });
});

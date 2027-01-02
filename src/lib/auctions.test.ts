import { describe, expect, it } from "vitest";
import { bidChoices, flagName } from "./auctions";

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

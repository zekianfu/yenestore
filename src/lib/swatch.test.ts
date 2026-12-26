import { describe, expect, it } from "vitest";
import { swatch, swatches } from "./swatch";

describe("colour dots", () => {
  it("knows colour names however the shop writes them", () => {
    expect(swatch("Midnight")).toBe("#232a35");
    expect(swatch("  natural   Titanium ")).toBe("#c8c0b4");
  });
  it("shows dots only when every colour is known", () => {
    expect(swatches(["Black", "Blue"])).toEqual(["#2b2b2d", "#3f6f9f"]);
    expect(swatches(["Black", "Ocean mist"])).toBeNull();
  });
});

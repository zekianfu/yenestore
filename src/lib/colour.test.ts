import { describe, expect, it } from "vitest";
import {
  MIN_CONTRAST,
  MIN_ON_BLACK,
  YENE_BLUE,
  YENE_BLUE_DARK,
  accentFor,
  blackContrast,
  contrastOn,
  readable,
  textAccent,
  tint,
  whiteContrast,
} from "./colour";

describe("readable", () => {
  it("keeps a colour white text already reads well on", () => {
    expect(readable("#2a78c0")).toEqual({ hex: "#2A78C0", darkened: false });
    expect(readable("#1C1C1E").darkened).toBe(false);
  });

  it("darkens a light colour just enough, so the server accepts it", () => {
    for (const light of ["#3288D5", "#FFD60A", "#34C759", "#FFFFFF", "#FF9500", "#AFC8E8"]) {
      const out = readable(light);
      expect(out.darkened, light).toBe(true);
      expect(whiteContrast(out.hex), light).toBeGreaterThanOrEqual(MIN_CONTRAST);
      expect(out.hex).toMatch(/^#[0-9A-F]{6}$/);
    }
    // Only as dark as needed: Peace Ride blue stays close to itself, not near black.
    expect(whiteContrast(readable("#3288D5").hex)).toBeLessThan(MIN_CONTRAST + 0.3);
  });
});

describe("dark look colours", () => {
  it("swaps only Yene Store's own blue for the lighter one", () => {
    expect(accentFor(null, "dark")).toBe(YENE_BLUE_DARK);
    expect(accentFor("#2a78c0", "dark")).toBe(YENE_BLUE_DARK);
    expect(accentFor("#2a78c0", "light")).toBe(YENE_BLUE);
    expect(accentFor(null, "light")).toBe(YENE_BLUE);
    // A shop's own colour that already shows on black stays exactly as chosen.
    expect(accentFor("#C4291E", "dark")).toBe("#C4291E");
  });

  it("lifts a near-black shop colour so it shows on black, and white text still reads on it", () => {
    for (const dark of ["#000000", "#1C1C1E", "#111827", "#2D3A55"]) {
      const out = accentFor(dark, "dark");
      expect(blackContrast(out), dark).toBeGreaterThanOrEqual(MIN_ON_BLACK);
      expect(whiteContrast(out), dark).toBeGreaterThanOrEqual(MIN_CONTRAST);
    }
    // Light look: never changed.
    expect(accentFor("#1C1C1E", "light")).toBe("#1C1C1E");
  });

  it("soft backgrounds are pale in the light look and a dark shade in the dark one", () => {
    expect(tint("#2A78C0")).toBe("rgb(234, 242, 249)");
    expect(tint("#2A78C0", "dark")).toBe("rgb(32, 51, 69)");
  });
});

describe("accent words in the dark look", () => {
  it("reads on dark grey rows and on its own soft background", () => {
    // Colours the review measured as too dark to read (purple, black, teal), and the default blue.
    for (const c of ["#6A1B9A", "#000000", "#00695C", "#1C1C1E", "#C4291E", null]) {
      const ink = textAccent(c, "dark");
      const base = accentFor(c, "dark");
      expect(contrastOn(ink, [44, 44, 46]), String(c)).toBeGreaterThanOrEqual(MIN_CONTRAST);
      const soft = tint(base, "dark").match(/\d+/g)!.map(Number) as [number, number, number];
      expect(contrastOn(ink, soft), String(c)).toBeGreaterThanOrEqual(MIN_CONTRAST);
    }
  });

  it("is the shop's own colour in the light look", () => {
    expect(textAccent("#6A1B9A", "light")).toBe("#6A1B9A");
    expect(textAccent(null, "light")).toBe(YENE_BLUE);
  });
});

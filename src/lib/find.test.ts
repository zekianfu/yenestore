import { beforeEach, describe, expect, it } from "vitest";
import {
  alertFor,
  chipText,
  chosenLook,
  filtersOn,
  forgetSearches,
  nearLook,
  NO_LOOK,
  placeOf,
  priceAt,
  PRICE_STEPS,
  readLook,
  recentSearches,
  rememberSearch,
  typedPart,
  withoutChip,
  writeLook,
  type FindChip,
} from "./find";

const chip = (group: string, key: string, en: string, more: Partial<FindChip> = {}): FindChip => ({
  group,
  key,
  label: { en, am: en },
  ...more,
});
/** What the server says for "white shoes under 5000". */
const READ = {
  rest: "shoes",
  chips: [
    chip("cat", "shoes", "Shoes", { without: "white under 5000" }),
    chip("colour", "white", "White", { without: "shoes under 5000" }),
    chip("price", "price", "Price", { min: null, max: 500_000, without: "white shoes" }),
  ],
};
const typed = { ...NO_LOOK, q: "white shoes under 5000" };

describe("a search as text", () => {
  it("is the same text for the same search, and reads back", () => {
    const look = {
      ...NO_LOOK,
      q: "  white   shoes ",
      tags: ["size:42", "colour:white", "size:42"],
      max: 5000,
      sale: true,
      sort: "up" as const,
    };
    const text = writeLook(look);
    expect(text).toBe("q=white+shoes&f=size%3A42%2Ccolour%3Awhite&max=5000&sale=1&sort=up");
    expect(readLook(text)).toEqual({ ...look, q: "white shoes", tags: ["size:42", "colour:white"] });
    expect(writeLook(readLook(text))).toBe(text);
  });

  it("nothing asked is no text; best match is the usual order; odd text is left out", () => {
    expect(writeLook(NO_LOOK)).toBe("");
    expect(writeLook({ q: "  ", exact: true })).toBe("");
    expect(writeLook({ q: "bag", sort: "best" })).toBe("q=bag");
    expect(readLook("q=ቦርሳ&f=evil,colour:&min=-3&max=abc&sort=worst")).toEqual({ ...NO_LOOK, q: "ቦርሳ" });
    expect(readLook(undefined)).toEqual(NO_LOOK);
    expect(readLook(writeLook({ q: "a&b=c%d+e#f" })).q).toBe("a&b=c%d+e#f");
  });
});

describe("taking filters off", () => {
  it("one read from the words takes its words away; one chosen leaves the words alone", () => {
    expect(withoutChip(typed, READ.chips[1]!)).toMatchObject({ q: "shoes under 5000" });
    const look = {
      ...NO_LOOK,
      q: "shoes",
      tags: ["colour:white", "size:42"],
      min: 500,
      max: 5000,
      sale: true,
    };
    expect(withoutChip(look, chip("colour", "white", "White")).tags).toEqual(["size:42"]);
    expect(withoutChip(look, chip("price", "price", "Price", { min: 50_000, max: 500_000 }))).toMatchObject({
      q: "shoes",
      min: null,
      max: null,
    });
    expect(withoutChip(look, chip("sale", "yes", "On sale"))).toMatchObject({ sale: false, max: 5000 });
  });

  it("the Filters page starts from what was read: words that became filters are filters", () => {
    const next = chosenLook(typed, READ);
    expect(next).toEqual({ ...NO_LOOK, q: "shoes", tags: ["colour:white"], max: 5000 });
    expect(filtersOn(next)).toBe(2);
    // Doing it again changes nothing.
    const again = [chip("cat", "shoes", "Shoes", { without: "" }), chip("colour", "white", "White")];
    expect(chosenLook(next, { rest: "shoes", chips: again })).toEqual(next);
    expect(chosenLook(typed, null)).toBe(typed);
  });

  it("'See all' of a close row gives up only what the row did", () => {
    const row = { title: { en: "", am: "" }, total: 9, items: [], q: "red shoes", drop: [] };
    expect(nearLook({ ...typed, q: "red shoes size 46", sort: "up" }, row)).toEqual({
      ...NO_LOOK,
      q: "red shoes",
    });
    const look = { ...NO_LOOK, q: "shoes", tags: ["colour:red", "size:46"], max: 3000, stock: true };
    expect(nearLook(look, { ...row, q: "shoes", drop: ["size"] })).toMatchObject({
      tags: ["colour:red"],
      max: 3000,
    });
    expect(nearLook(look, { ...row, q: "shoes", drop: ["price", "stock"] })).toMatchObject({
      max: null,
      stock: false,
    });
  });
});

describe("words on the page", () => {
  it("prices", () => {
    const price = (min: number | null, max: number | null) =>
      chipText(chip("price", "price", "Price", { min, max }));
    expect(price(null, 500_000)).toBe("Up to ETB 5,000");
    expect(price(50_000, null)).toBe("From ETB 500");
    expect(price(50_000, 500_000)).toBe("ETB 500 – 5,000");
    expect(price(50_000, 50_000)).toBe("ETB 500");
  });

  it("the typed part of a suggestion", () => {
    expect(typedPart("sneakers white", "Sne")).toEqual(["sne", "akers white"]);
    expect(typedPart("sneakers", "sneek")).toEqual(["", "sneakers"]);
    expect(typedPart("ቦርሳ", "ቦ")).toEqual(["ቦ", "ርሳ"]);
  });

  it("an alert keeps the price apart and is named by what was asked", () => {
    expect(alertFor(typed, READ.chips)).toEqual({
      label: "White shoes",
      price: 5000,
      find: { q: "white shoes", f: "", minPrice: null, sale: false },
    });
    const look = { ...NO_LOOK, q: "shoes", tags: ["colour:red", "size:46"], min: 1000 };
    const chips = [
      chip("cat", "shoes", "Shoes", { without: "" }),
      chip("colour", "red", "Red"),
      chip("size", "46", "Size 46"),
      chip("price", "price", "Price", { min: 100_000, max: null }),
    ];
    expect(alertFor(look, chips)).toEqual({
      label: "Shoes, red, size 46",
      price: null,
      find: { q: "shoes", f: "colour:red,size:46", minPrice: 1000, sale: false },
    });
    expect(alertFor({ ...NO_LOOK, q: "x".repeat(80) }, []).label).toHaveLength(60);
  });
});

describe("the price slider", () => {
  it("ends at the real prices, says round ones between, and comes back to the same place", () => {
    expect(priceAt(0, 350, 185_000)).toBe(350);
    expect(priceAt(PRICE_STEPS, 350, 185_000)).toBe(185_000);
    let last = 0;
    for (let i = 0; i <= PRICE_STEPS; i++) {
      const p = priceAt(i, 350, 185_000);
      expect(p).toBeGreaterThanOrEqual(last);
      expect(Math.abs(placeOf(p, 350, 185_000) - i)).toBeLessThanOrEqual(1);
      last = p;
    }
    expect(String(priceAt(50, 350, 185_000))).toMatch(/^\d\d0+$/);
  });
  it("one price only, or free things, break nothing", () => {
    expect([priceAt(50, 500, 500), placeOf(500, 500, 500)]).toEqual([500, 0]);
    expect(priceAt(50, 0, 0)).toBe(0);
    expect(priceAt(50, 0, 900)).toBeGreaterThan(0);
  });
});

describe("recent searches", () => {
  const box = new Map<string, string>();
  beforeEach(() => {
    box.clear();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => box.get(k) ?? null,
        setItem: (k: string, v: string) => void box.set(k, v),
        removeItem: (k: string) => void box.delete(k),
      },
    });
  });
  it("newest first, once each, eight at most, and apart for each account", () => {
    for (const q of ["bag", "Shoes", "x", " shoes ", "ቀሚስ", "a1", "a2", "a3", "a4", "a5", "a6"])
      rememberSearch(7, q);
    expect(recentSearches(7)).toEqual(["a6", "a5", "a4", "a3", "a2", "a1", "ቀሚስ", "shoes"]);
    expect(recentSearches(8)).toEqual([]);
    forgetSearches(7);
    expect(recentSearches(7)).toEqual([]);
  });
  it("what can't be read is an empty list", () => {
    box.set("find:recent:7", "{not json");
    expect(recentSearches(7)).toEqual([]);
    box.set("find:recent:7", '[1,null,"bag"]');
    expect(recentSearches(7)).toEqual(["bag"]);
  });
});

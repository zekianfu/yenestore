import { describe, expect, it } from "vitest";
import {
  canAdd,
  dropPart,
  fromBox,
  holiday,
  isEmpty,
  lookDays,
  movePart,
  newPart,
  putPart,
  samePage,
  toBox,
  type Part,
} from "./shop-page";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const parts: Part[] = [
  { id: "line", kind: "line", on: true, text: "Hi" },
  { ...newPart("banner", []), id: "banner" },
  { id: "new", kind: "new", on: true },
];

describe("the shop page", () => {
  it("knows the holidays", () => {
    expect([2024, 2025, 2026, 2027].map((y) => iso(holiday("fasika", y)))).toEqual([
      "2024-05-05",
      "2025-04-20",
      "2026-04-12",
      "2027-05-02",
    ]);
    expect(iso(holiday("genna", 2027))).toBe("2027-01-07");
    expect(iso(holiday("timket", 2027))).toBe("2027-01-19");
    expect(iso(holiday("timket", 2028))).toBe("2028-01-20");
  });

  it("suggests the days around the next one, in Addis time", () => {
    const d = lookDays("genna", Date.parse("2027-01-01T09:00:00Z"));
    expect([toBox(d.from), toBox(d.until)]).toEqual(["2026-12-30T08:00", "2027-01-08T00:00"]);
    expect(toBox(lookDays("genna", Date.parse("2027-01-07T21:00:00Z")).until)).toBe("2028-01-08T00:00");
  });

  it("reads the day box as Addis time", () => {
    expect(fromBox("2027-01-08T00:00")).toBe("2027-01-07T21:00:00.000Z");
    expect(fromBox("")).toBeNull();
    expect(toBox(null)).toBe("");
  });

  it("puts a new collection after the banner, and a second one after the first", () => {
    const one = newPart(
      "collection",
      parts.map((p) => p.id),
    );
    const first = putPart(parts, one);
    expect(first.map((p) => p.id)).toEqual(["line", "banner", one.id, "new"]);
    const two = newPart(
      "collection",
      first.map((p) => p.id),
    );
    expect(putPart(first, two).map((p) => p.id)).toEqual(["line", "banner", one.id, two.id, "new"]);
    expect(putPart(first, { ...one, on: false })[2]!.on).toBe(false);
  });

  it("gives two new banners made at the same moment two ids", () => {
    expect(newPart("banner", []).id).not.toBe(newPart("banner", []).id);
    expect(newPart("banner", []).id).toMatch(/^banner-[0-9a-f]{8}$/);
    expect(newPart("faq", []).id).toBe("faq");
  });

  it("knows its own page again, whatever the order of the fields", () => {
    const a = { parts, looks: {} };
    const b = {
      looks: {},
      parts: parts.map((x) => Object.fromEntries(Object.entries(x).reverse()) as never),
    };
    expect(samePage(a, b)).toBe(true);
    expect(samePage(a, { ...a, parts: movePart(parts, 0, 1) })).toBe(false);
  });

  it("offers only what there is room for", () => {
    expect(canAdd(parts)).toEqual(["banner", "collection", "best", "faq", "about"]);
  });

  it("moves parts and stays inside the page", () => {
    expect(movePart(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(movePart(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
  });

  it("clears what led to a part that is gone", () => {
    const banner: Part = { ...parts[1]!, opens: { to: "part", id: "new" } } as Part;
    const left = dropPart({ parts: [banner, parts[2]!], looks: {} }, "new");
    expect(left.parts).toEqual([{ ...banner, opens: null }]);
  });

  it("knows an empty part", () => {
    expect(isEmpty(parts[1]!)).toBe(true);
    expect(isEmpty(parts[0]!)).toBe(false);
    expect(isEmpty({ id: "faq", kind: "faq", on: true, items: [{ q: "Hm?", a: "" }] })).toBe(true);
  });
});

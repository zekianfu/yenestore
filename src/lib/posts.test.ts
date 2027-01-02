import { describe, expect, it } from "vitest";
import { chunks, inTab, nextId, pieces, sizesFrom, type PostItem } from "./posts";

const item = (id: number, needs: PostItem["needs"]): PostItem => ({
  id,
  needs,
  name: `Item ${id}`,
  priceSantim: 100,
  sizes: [],
  categoryId: null,
  pieces: null,
  sameAs: null,
  postedAt: null,
  words: "",
  marks: [],
  photos: [],
});

describe("the post with its parts marked", () => {
  it("cuts the words at the marks and loses nothing", () => {
    const words = "Kemis new\n3,200 birr\n0911";
    const cut = pieces(words, [
      { kind: "price", from: 10, to: 15 },
      { kind: "name", from: 0, to: 5 },
      { kind: "left", from: 21, to: 25 },
    ]);
    expect(cut).toEqual([
      { text: "Kemis", kind: "name" },
      { text: " new\n", kind: null },
      { text: "3,200", kind: "price" },
      { text: " birr\n", kind: null },
      { text: "0911", kind: "left" },
    ]);
  });
  it("leaves out marks that overlap or run past the end", () => {
    const words = "abcdef";
    const cut = pieces(words, [
      { kind: "name", from: 0, to: 4 },
      { kind: "size", from: 2, to: 5 },
      { kind: "price", from: 5, to: 99 },
      { kind: "left", from: 5, to: 5 },
    ]);
    expect(cut.map((c) => c.text).join("")).toBe(words);
    expect(cut.filter((c) => c.kind)).toHaveLength(1);
  });
});

describe("sizes as typed", () => {
  it("reads commas in both languages, once each", () => {
    expect(sizesFrom("S, M ,l, m,, XL")).toEqual(["S", "M", "l", "XL"]);
    expect(sizesFrom("38፣ 39 ፣40/41")).toEqual(["38", "39", "40", "41"]);
    expect(sizesFrom("  ")).toEqual([]);
    expect(sizesFrom(Array.from({ length: 20 }, (_, i) => i).join(","))).toHaveLength(12);
  });
});

describe("going through the list", () => {
  const items = [item(1, null), item(2, "price"), item(3, null), item(4, "same"), item(5, null)];
  it("splits it in ready and needs you", () => {
    expect(inTab(items, "ready").map((i) => i.id)).toEqual([1, 3, 5]);
    expect(inTab(items, "needs").map((i) => i.id)).toEqual([2, 4]);
  });
  it("goes to the next of the same kind, then to the start, and ends", () => {
    expect(nextId(items, "ready", 1, new Set([1]))).toBe(3);
    expect(nextId(items, "ready", 5, new Set([5]))).toBe(1);
    expect(nextId(items, "needs", 2, new Set([2]))).toBe(4);
    expect(nextId(items, "needs", 4, new Set([2, 4]))).toBeNull();
  });
  it("asks the server for fifty at a time", () => {
    expect(chunks(Array.from({ length: 120 }, (_, i) => i)).map((c) => c.length)).toEqual([50, 50, 20]);
  });
});

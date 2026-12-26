import { describe, expect, it } from "vitest";
import { combos, keyOf, remapRows, toSantim, type Row } from "./variants";

describe("toSantim", () => {
  it("reads thousands and both decimal marks", () => {
    expect(toSantim("78,000")).toBe(7_800_000);
    expect(toSantim("1,250,000")).toBe(125_000_000);
    expect(toSantim("78000")).toBe(7_800_000);
    expect(toSantim("78,50")).toBe(7_850);
    expect(toSantim("78.50")).toBe(7_850);
    expect(toSantim(" 2 300 ")).toBe(230_000);
  });
  it("refuses what isn't a price", () => {
    for (const bad of ["", "0", "-5", "abc", "1.234", "1,2,3", "1000000001"])
      expect(toSantim(bad)).toBeNull();
  });
});

const row = (id: number, price: string, stock = "1"): Row => ({
  id,
  price,
  stock,
  seen: Number(stock),
  held: 0,
});

describe("remapRows", () => {
  it("giving a phone sold by storage its first colour keeps every version", () => {
    const rows = { [keyOf(["128 GB"])]: row(1, "62000"), [keyOf(["256 GB"])]: row(2, "71500") };
    const out = remapRows(rows, new Set(), new Set(Object.keys(rows)), ["Storage"], ["Storage", "Colour"], {
      Colour: "Blue",
    });
    expect(out.rows[keyOf(["128 GB", "Blue"])]?.id).toBe(1);
    expect(out.rows[keyOf(["256 GB", "Blue"])]?.id).toBe(2);
    // The new combinations line up with what the screen builds.
    expect(
      combos([["128 GB", "256 GB"], ["Blue"]])
        .map(keyOf)
        .every((k) => k in out.rows),
    ).toBe(true);
  });

  it("a product without options keeps its one version when it gets an option", () => {
    const out = remapRows({ "": row(9, "2300") }, new Set(), new Set([""]), [], ["Colour"], {
      Colour: "Black",
    });
    expect(out.rows[keyOf(["Black"])]?.id).toBe(9);
  });

  it("dropping an option keeps the row on screen, not a hidden one", () => {
    const rows = { [keyOf(["128 GB", "Blue"])]: row(1, "62000"), [keyOf(["128 GB", "Black"])]: row(2, "1") };
    const hidden = new Set([keyOf(["128 GB", "Black"])]);
    const out = remapRows(
      rows,
      hidden,
      new Set([keyOf(["128 GB", "Blue"])]),
      ["Storage", "Colour"],
      ["Storage"],
      {},
    );
    expect(out.rows[keyOf(["128 GB"])]?.id).toBe(1);
    expect(out.hidden.size).toBe(0);
  });

  it("rows of values the owner removed never win over the row on screen", () => {
    // 128/Black (id 1, 0 left) and 128/Blue (id 2, 5 left); the owner removes Black, then Blue.
    const rows = {
      [keyOf(["128 GB", "Black"])]: row(1, "62000", "0"),
      [keyOf(["128 GB", "Blue"])]: row(2, "62000", "5"),
    };
    const onScreen = new Set([keyOf(["128 GB", "Blue"])]); // Black already removed
    const out = remapRows(rows, new Set(), onScreen, ["Storage", "Colour"], ["Storage"], {});
    expect(out.rows[keyOf(["128 GB"])]).toMatchObject({ id: 2, stock: "5" });
  });

  it("a leftover row doesn't un-hide a hidden combination", () => {
    const rows = { [keyOf(["128 GB", "Black"])]: row(1, "1"), [keyOf(["256 GB", "Black"])]: row(2, "1") };
    const hidden = new Set([keyOf(["256 GB", "Blue"])]);
    // Only 128/Blue is on screen; 256/Black is a leftover from a removed value.
    const out = remapRows(
      rows,
      hidden,
      new Set([keyOf(["128 GB", "Blue"])]),
      ["Storage", "Colour"],
      ["Storage"],
      {},
    );
    expect(out.hidden.has(keyOf(["256 GB"]))).toBe(true);
  });

  it("a combination on screen with nothing typed yet is never hidden by an old hidden key", () => {
    // Storage 128/256 × Colour Blue/Black; 256·Black hidden; Black removed (its hidden key stays);
    // 256·Blue is on screen but has no row yet; now Blue, the last colour, is removed.
    const row = (id: number): Row => ({ id, price: "1", stock: "1", seen: 1, held: 0 });
    const out = remapRows(
      { [keyOf(["128 GB", "Blue"])]: row(1), [keyOf(["128 GB", "Black"])]: row(2) },
      new Set([keyOf(["256 GB", "Black"])]),
      new Set([keyOf(["128 GB", "Blue"]), keyOf(["256 GB", "Blue"])]),
      ["Storage", "Colour"],
      ["Storage"],
      {},
    );
    expect(out.hidden.has(keyOf(["256 GB"]))).toBe(false);
    expect(out.rows[keyOf(["128 GB"])]?.id).toBe(1);
  });
});

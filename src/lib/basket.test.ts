import { describe, expect, it } from "vitest";
import type { Shop } from "./api";
import { asksOf, feeFor, tidy, zoneFor, type OpenPart, type PartLine } from "./basket";
import type { CartItem } from "./cart";

const item = (variantId: number, qty = 1): CartItem => ({
  variantId,
  qty,
  priceSantim: 100,
  productName: `Item ${variantId}`,
  productPublicId: "a",
  options: [],
});
const line = (variantId: number, more: Partial<PartLine> = {}) =>
  ({
    variantId,
    qty: 1,
    unitSantim: 100,
    normalSantim: 100,
    inStock: true,
    left: null,
    maxQty: 10,
    ...more,
  }) as PartLine;
const part = (
  code: string,
  lines: PartLine[],
  more: Partial<OpenPart> = {},
  shop: Partial<Shop> = {},
): OpenPart => ({
  code,
  gone: false,
  shop: { code, freeDeliveryAboveSantim: null, ...shop } as Shop,
  zones: [
    { id: 1, name: "Bole", feeSantim: 10000 },
    { id: 2, name: "Piassa", feeSantim: 15000 },
  ],
  myZoneId: null,
  hasCodes: false,
  quote: { lines, subtotalSantim: lines.reduce((n, l) => n + l.unitSantim * l.qty, 0), codeSantim: 0 },
  ...more,
});

describe("the cart of all shops", () => {
  it("asks about ticked and unticked items apart, in the same order every time", () => {
    const carts = { b: [item(3)], a: [item(1), item(2, 4)], c: [] };
    expect(asksOf(carts, new Set([2]))).toEqual([
      { code: "a", ticked: true, lines: [{ variantId: 1, qty: 1 }] },
      { code: "a", ticked: false, lines: [{ variantId: 2, qty: 4 }] },
      { code: "b", ticked: true, lines: [{ variantId: 3, qty: 1 }] },
    ]);
  });

  it("takes out what isn't sold, lowers what is short, and leaves the rest alone", () => {
    const carts = { a: [item(1), item(2, 5), item(3)], b: [item(4)], c: [item(5)] };
    const basket = [
      { ticked: true, part: part("a", [line(1, { inStock: false, left: 0 }), line(2, { left: 2 })]) },
      { ticked: false, part: part("a", [line(3)]) },
      { ticked: true, part: { code: "b", gone: true as const } },
      { ticked: true, part: part("c", [line(5)]) },
    ];
    const r = tidy(carts, basket);
    expect(r.removed).toEqual(["Item 1", "Item 4"]);
    expect(r.lowered).toEqual(["Item 2"]);
    expect(r.changed).toEqual({ a: [item(2, 2), item(3)], b: [] });
  });

  it("doesn't touch a cart the server hasn't answered about", () => {
    expect(tidy({ a: [item(1)] }, [])).toEqual({ changed: {}, removed: [], lowered: [] });
  });

  it("knows the delivery fee only when it can't be another one", () => {
    const p = part("a", [line(1)]);
    expect(feeFor(p, 2)).toBe(15000);
    expect(feeFor(p, null)).toBeNull();
    expect(feeFor({ ...p, zones: [p.zones[0]!] }, null)).toBe(10000);
    expect(feeFor(part("a", [line(1)], {}, { freeDeliveryAboveSantim: 100 }), 2)).toBe(0);
    expect(feeFor(part("a", [line(1)], {}, { freeDeliveryAboveSantim: 101 }), 2)).toBe(15000);
  });

  it("offers the area picked for another shop before the last one used here", () => {
    const p = part("a", [line(1)], { myZoneId: 1 });
    expect(zoneFor(p, undefined, null)).toBe(1);
    expect(zoneFor(p, undefined, "Piassa")).toBe(2);
    expect(zoneFor(p, 1, "Piassa")).toBe(1);
    expect(zoneFor(p, 99, "Adama")).toBe(1);
  });
});

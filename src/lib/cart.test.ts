import { describe, expect, it } from "vitest";
import { addToCart, cartCount, cartTotal, setQty, type CartItem } from "./cart";

const item = (variantId: number, qty = 1, priceSantim = 100_00): CartItem => ({
  variantId,
  qty,
  priceSantim,
  productName: `P${variantId}`,
  productPublicId: "AbC234",
  options: [],
});

describe("cart", () => {
  it("adds, merges up to the shop's limit, changes and removes lines", () => {
    let c = addToCart([], item(1, 2), 10);
    c = addToCart(c, item(1, 9), 10);
    expect(c).toHaveLength(1);
    expect(c[0]!.qty).toBe(10);
    c = addToCart(c, item(2, 1, 50_00), 10);
    expect(cartCount(c)).toBe(11);
    expect(cartTotal(c)).toBe(10 * 100_00 + 50_00);
    c = setQty(c, 1, 0);
    expect(c.map((i) => i.variantId)).toEqual([2]);
  });
});

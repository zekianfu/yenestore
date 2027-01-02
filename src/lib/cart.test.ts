import { describe, expect, it } from "vitest";
import { addToCart, afterOrder, cartFull, cartCount, cartTotal, setQty, type CartItem } from "./cart";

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

  it("is full at 20 different items, and still takes more of one that is there", () => {
    const c = Array.from({ length: 20 }, (_, i) => item(i + 1));
    expect(cartFull(c.slice(1), [1])).toBe(false);
    expect(cartFull(c, [20])).toBe(false);
    expect(cartFull(c, [21])).toBe(true);
    expect(cartFull(c.slice(0, 18), [19, 20, 21])).toBe(true);
  });

  it("keeps what the order doesn't have: a lost answer gives back the first order", () => {
    const c = [item(1), item(2), item(3)];
    expect(afterOrder(c, [item(1), item(2)], [{ variantId: 1 }]).map((i) => i.variantId)).toEqual([2, 3]);
    // An older server doesn't say which items: then what was sent.
    expect(afterOrder(c, [item(1), item(2)], [{}]).map((i) => i.variantId)).toEqual([3]);
  });
});

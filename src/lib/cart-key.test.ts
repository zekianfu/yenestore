import { describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();
vi.mock("./telegram", () => ({
  storageGet: async (k: string) => store.get(k) || null,
  storageSet: async (k: string, v: string) => {
    store.set(k, v);
  },
}));

const { checkoutKey, forgetCheckoutKey, markCheckoutUncertain, settleCheckoutKey } = await import("./cart");

const item = (variantId: number, qty = 1) => ({
  variantId,
  qty,
  priceSantim: 100_00,
  productName: `P${variantId}`,
  productPublicId: "AbC234",
  options: [],
});

describe("checkout key", () => {
  it("stays the same for the same cart, even after leaving and coming back", async () => {
    const a = await checkoutKey("bole", [item(1), item(2, 3)]);
    expect(a).toMatch(/^[A-Za-z0-9_-]{16,40}$/);
    expect(await checkoutKey("bole", [item(2, 3), item(1)])).toBe(a);
  });

  it("changes when the cart changes, per shop, and after the order is placed", async () => {
    const a = await checkoutKey("bole", [item(1)]);
    const b = await checkoutKey("bole", [item(1, 2)]);
    expect(b).not.toBe(a);
    expect(await checkoutKey("merkato", [item(1, 2)])).not.toBe(b);
    await forgetCheckoutKey("bole");
    expect(await checkoutKey("bole", [item(1, 2)])).not.toBe(b);
  });

  it("after a lost answer, keeps the key even if the cart changed, until the server answers", async () => {
    const a = await checkoutKey("kidus", [item(5)]);
    await markCheckoutUncertain("kidus");
    expect(await checkoutKey("kidus", [item(5, 2)])).toBe(a);
    await settleCheckoutKey("kidus");
    expect(await checkoutKey("kidus", [item(5, 3)])).not.toBe(a);
  });

  it("never brings back a key older than a day", async () => {
    const a = await checkoutKey("old", [item(9)]);
    const raw = JSON.parse(store.get("ck_old")!) as { at: number };
    store.set("ck_old", JSON.stringify({ ...raw, at: Date.now() - 25 * 3600_000 }));
    expect(await checkoutKey("old", [item(9)])).not.toBe(a);
  });
});

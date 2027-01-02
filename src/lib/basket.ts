import { createContext, useContext } from "react";
import { api, type Shop, type ShopPage } from "./api";
import { addToCart, cartFull, type CartItem } from "./cart";
import type { QuoteLine } from "./deals";
import { useDebounced, useLoad } from "./load";

/** What the server answers about one shop's part of the cart (services/basket.ts). */
export interface PartLine extends QuoteLine {
  options: string[];
  inStock: boolean;
  /** 0 to 3 when that few are left, else null. */
  left: number | null;
  photo: string | null;
}
export type Part =
  | { code: string; gone: true }
  | {
      code: string;
      gone: false;
      shop: Shop;
      zones: ShopPage["zones"];
      myZoneId: number | null;
      hasCodes: boolean;
      quote: { lines: PartLine[]; subtotalSantim: number; codeSantim: number };
    };
export type OpenPart = Extract<Part, { gone: false }>;
export type Carts = Record<string, CartItem[]>;

/** How many pieces are in the carts of all shops, for the Cart tab. Set once, in App. */
export const CartCount = createContext(0);
export const useCartCount = () => useContext(CartCount);

/** Items the buyer unticked in the cart, while the app is open. Everything starts ticked. */
export const unticked = new Set<number>();

/** One question to the server: a shop, and the lines priced together. */
interface Ask {
  code: string;
  ticked: boolean;
  lines: Array<{ variantId: number; qty: number }>;
}

/** Ticked and unticked lines are asked about apart: what isn't ordered must not lower a price. */
export function asksOf(carts: Carts, off: ReadonlySet<number>): Ask[] {
  return Object.keys(carts)
    .sort()
    .flatMap((code) =>
      [true, false].flatMap((ticked) => {
        const lines = carts[code]!.filter((i) => off.has(i.variantId) !== ticked).map((i) => ({
          variantId: i.variantId,
          qty: i.qty,
        }));
        return lines.length ? [{ code, ticked, lines }] : [];
      }),
    );
}

/** The server answers about 20 parts at a time. */
const AT_ONCE = 20;

/** What the carts cost now and how each shop delivers. `fresh` = the answer is for these amounts. */
export function useBasket(carts: Carts, off: ReadonlySet<number>) {
  const sig = JSON.stringify(asksOf(carts, off));
  const slow = useDebounced(sig, 250);
  const r = useLoad(async () => {
    const asks = JSON.parse(slow) as Ask[];
    const packs: Ask[][] = [];
    for (let i = 0; i < asks.length; i += AT_ONCE) packs.push(asks.slice(i, i + AT_ONCE));
    const answers = await Promise.all(
      packs.map((p) =>
        api<{ shops: Part[] }>("/cart", { body: { shops: p.map(({ code, lines }) => ({ code, lines })) } }),
      ),
    );
    const parts = answers.flatMap((a) => a.shops);
    return { sig: slow, parts: asks.map((a, i) => ({ ticked: a.ticked, part: parts[i]! })) };
  }, [slow]);
  return { parts: r.data?.parts ?? null, fresh: r.data?.sig === sig, error: r.error, reload: r.reload };
}
export type Basket = NonNullable<ReturnType<typeof useBasket>["parts"]>;

/** What is no longer sold is taken out, and what is short is lowered: the cart as it can be ordered. */
export function tidy(carts: Carts, basket: Basket) {
  const removed: string[] = [];
  const lowered: string[] = [];
  const changed: Carts = {};
  for (const [code, items] of Object.entries(carts)) {
    const parts = basket.filter((b) => b.part.code === code).map((b) => b.part);
    if (!parts.length) continue;
    const lines = new Map(
      parts.flatMap((p) => (p.gone ? [] : p.quote.lines.map((l) => [l.variantId, l] as const))),
    );
    const next = items.flatMap((i) => {
      const l = lines.get(i.variantId);
      if (!l || !l.inStock) {
        removed.push(i.productName);
        return [];
      }
      const most = Math.min(l.maxQty, l.left ?? Infinity);
      if (i.qty > most) {
        lowered.push(i.productName);
        return [{ ...i, qty: most }];
      }
      return [i];
    });
    if (next.length !== items.length || next.some((n, k) => n.qty !== items[k]!.qty)) changed[code] = next;
  }
  return { changed, removed, lowered };
}

/**
 * What a shop takes for delivery to this area: 0 = free, null = the area isn't chosen and the areas
 * don't all cost the same. The server's own rule; it checks the fee again when the order comes.
 */
export function feeFor(part: OpenPart, zoneId: number | null): number | null {
  const { shop, zones, quote } = part;
  if (shop.freeDeliveryAboveSantim !== null && quote.subtotalSantim >= shop.freeDeliveryAboveSantim) return 0;
  const zone = zones.find((z) => z.id === zoneId);
  if (zone) return zone.feeSantim;
  const fees = new Set(zones.map((z) => z.feeSantim));
  return fees.size === 1 ? [...fees][0]! : null;
}

/** The area for a shop: the one picked for it, else the one just picked for another shop, else the last. */
export function zoneFor(part: OpenPart, picked: number | undefined, lastName: string | null): number | null {
  const has = (id: number | null | undefined) => part.zones.find((z) => z.id === id)?.id ?? null;
  return has(picked) ?? part.zones.find((z) => z.name === lastName)?.id ?? has(part.myZoneId);
}

/** "Order again": what can still be bought goes into the cart, at today's price. */
export async function orderAgain(
  code: string,
  orderId: string,
  update: (code: string, fn: (items: CartItem[]) => CartItem[]) => void,
  inCart: CartItem[],
): Promise<{ added: number; missing: string[]; full?: boolean }> {
  const r = await api<{ lines: CartItem[]; missing: string[] }>(`/shops/${code}/orders/${orderId}/again`, {
    method: "POST",
  });
  if (
    cartFull(
      inCart,
      r.lines.map((l) => l.variantId),
    )
  )
    return { added: 0, missing: r.missing, full: true };
  for (const l of r.lines) unticked.delete(l.variantId);
  if (r.lines.length)
    update(code, (items) =>
      // As many as that order had, not on top of what is in the cart already.
      r.lines.reduce(
        (all, l) =>
          addToCart(
            all.filter((i) => i.variantId !== l.variantId),
            l,
            l.qty,
          ),
        items,
      ),
    );
  return { added: r.lines.length, missing: r.missing };
}

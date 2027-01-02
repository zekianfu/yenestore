import type { ApiError } from "./api";
import { storageAll, storageGet, storageSet } from "./telegram";

/**
 * One cart per shop, saved in Telegram's CloudStorage (it follows the buyer to their other
 * devices) with a copy on this device. Prices here are what the buyer saw; the API checks them
 * again at checkout and reports any change.
 */
export interface CartItem {
  variantId: number;
  qty: number;
  priceSantim: number;
  productName: string;
  productPublicId: string;
  options: string[];
}

/** CloudStorage keeps at most 4096 characters per key, which is about this many different items. */
export const CART_LINES = 20;
/** True when one more different item wouldn't fit. Adding to an item that is there always fits. */
export const cartFull = (items: CartItem[], variantIds: number[]) =>
  new Set([...items.map((i) => i.variantId), ...variantIds]).size > Math.max(CART_LINES, items.length);

const key = (shopCode: string) => `cart_${shopCode}`;

export async function loadCart(shopCode: string): Promise<CartItem[]> {
  return read(await storageGet(key(shopCode)));
}

/** The carts of every shop, for the one cart of all shops. */
export async function loadCarts(): Promise<Record<string, CartItem[]>> {
  const all = await storageAll(key(""));
  return Object.fromEntries(Object.entries(all).map(([k, raw]) => [k.slice(key("").length), read(raw)]));
}

function read(raw: string | null): CartItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed.filter(isItem).slice(0, 50) as CartItem[]) : [];
  } catch {
    return [];
  }
}

export function saveCart(shopCode: string, items: CartItem[]): Promise<void> {
  return storageSet(key(shopCode), JSON.stringify(items.slice(0, CART_LINES)));
}

export function addToCart(items: CartItem[], item: CartItem, max: number): CartItem[] {
  const existing = items.find((i) => i.variantId === item.variantId);
  if (existing) {
    return items.map((i) =>
      i.variantId === item.variantId ? { ...i, ...item, qty: Math.min(max, i.qty + item.qty) } : i,
    );
  }
  return [...items, { ...item, qty: Math.min(max, item.qty) }];
}

/**
 * After an order: only what is in it leaves the cart. A checkout sent again after a lost answer gets
 * the first order back, which may not have what was added since.
 */
export function afterOrder(
  items: CartItem[],
  sent: CartItem[],
  ordered: Array<{ variantId?: number }>,
): CartItem[] {
  const known = ordered.every((o) => o.variantId !== undefined);
  const gone = new Set((known ? ordered : sent).map((o) => o.variantId));
  return items.filter((i) => !gone.has(i.variantId));
}

export function setQty(items: CartItem[], variantId: number, qty: number): CartItem[] {
  return qty <= 0
    ? items.filter((i) => i.variantId !== variantId)
    : items.map((i) => (i.variantId === variantId ? { ...i, qty } : i));
}

/**
 * After "out of stock": what is gone is taken out and what is short is lowered, with the names, so
 * the buyer isn't left guessing which item stopped the order.
 */
export function afterNoStock(items: CartItem[], err: ApiError) {
  const gone = (err.fields?.variantIds ?? []) as number[];
  const short = (err.fields?.short ?? []) as Array<{ variantId: number; left: number; busy: boolean }>;
  const removed: string[] = [];
  const lowered: string[] = [];
  const next = items.flatMap((i) => {
    const s = short.find((x) => x.variantId === i.variantId);
    if (gone.includes(i.variantId) || (s && !s.busy && s.left <= 0)) {
      removed.push(i.productName);
      return [];
    }
    if (s && !s.busy && s.left < i.qty) {
      lowered.push(i.productName);
      return [{ ...i, qty: s.left }];
    }
    return [i];
  });
  return { items: next, removed, lowered };
}

export const cartCount = (items: CartItem[]) => items.reduce((n, i) => n + i.qty, 0);
export const cartTotal = (items: CartItem[]) => items.reduce((n, i) => n + i.qty * i.priceSantim, 0);

function isItem(v: unknown): boolean {
  const i = v as Partial<CartItem>;
  return (
    typeof i?.variantId === "number" &&
    typeof i.qty === "number" &&
    i.qty > 0 &&
    typeof i.priceSantim === "number" &&
    typeof i.productName === "string" &&
    typeof i.productPublicId === "string" &&
    Array.isArray(i.options)
  );
}

/**
 * The key for one checkout, saved with the cart so it survives leaving the cart page or closing
 * the app: sending the same cart again gets the same key, so the server gives back the order it
 * already made. A changed cart gets a new key, except after a lost answer ("uncertain"): then the
 * same key is sent whatever changed, until the server answers clearly. Keys last 24 hours.
 */
const checkoutSlot = (shopCode: string) => `ck_${shopCode}`;
const KEY_HOURS = 24;
const cartSig = (items: CartItem[]) =>
  items
    .map((i) => `${i.variantId}:${i.qty}:${i.priceSantim}`)
    .sort()
    .join(",");

interface Slot {
  key: string;
  sig: string;
  at: number;
  uncertain?: boolean;
}

async function readSlot(shopCode: string): Promise<Slot | null> {
  const raw = await storageGet(checkoutSlot(shopCode));
  try {
    const s = raw ? (JSON.parse(raw) as Partial<Slot>) : null;
    if (
      s &&
      typeof s.key === "string" &&
      /^[A-Za-z0-9_-]{16,40}$/.test(s.key) &&
      typeof s.sig === "string" &&
      typeof s.at === "number" &&
      Date.now() - s.at < KEY_HOURS * 3600_000
    )
      return s as Slot;
  } catch {
    // none
  }
  return null;
}

export async function checkoutKey(shopCode: string, items: CartItem[]): Promise<string> {
  const sig = cartSig(items);
  const saved = await readSlot(shopCode);
  if (saved && (saved.sig === sig || saved.uncertain)) {
    if (saved.sig !== sig) await storageSet(checkoutSlot(shopCode), JSON.stringify({ ...saved, sig }));
    return saved.key;
  }
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const key = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  await storageSet(checkoutSlot(shopCode), JSON.stringify({ key, sig, at: Date.now() } satisfies Slot));
  return key;
}

/** The answer was lost: the order may exist. The next try sends the same key whatever changed. */
export async function markCheckoutUncertain(shopCode: string): Promise<void> {
  const saved = await readSlot(shopCode);
  if (saved) await storageSet(checkoutSlot(shopCode), JSON.stringify({ ...saved, uncertain: true }));
}

/** The server answered clearly that nothing was made: a changed cart may get a new key again. */
export async function settleCheckoutKey(shopCode: string): Promise<void> {
  const saved = await readSlot(shopCode);
  if (saved?.uncertain)
    await storageSet(checkoutSlot(shopCode), JSON.stringify({ ...saved, uncertain: false }));
}

/**
 * After the order is placed: the next checkout gets a new key. "{}" (not "") so it also covers
 * an older copy kept on this device.
 */
export function forgetCheckoutKey(shopCode: string): Promise<void> {
  return storageSet(checkoutSlot(shopCode), "{}");
}

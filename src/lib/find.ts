/**
 * The search (1 Jan 2027, design-renders-2027-01-01-search): what the server answers, and a search
 * written as text, the same as in the address of GET /find. The text is part of the page's place, so
 * Back returns to the very same results.
 */
import type { MarketItem, MarketShop } from "./api";
import { language } from "./i18n";
import { tf } from "./i18n-find";
import { amount, etb } from "./money";

/** What the server names in both languages: categories, colours, filters. */
export interface Both {
  en: string;
  am: string;
}
export const say = (b: Both) => (language() === "am" ? b.am : b.en);

export type FindSort = "best" | "up" | "down" | "new";
export const SORTS: FindSort[] = ["best", "up", "down", "new"];

/** A filter that is on. One read from the words has `without`: the search without those words. */
export interface FindChip {
  group: string;
  key: string;
  label: Both;
  /** Only the price, in santim. */
  min?: number | null;
  max?: number | null;
  without?: string;
}
export interface NearRow {
  title: Both;
  total: number;
  items: MarketItem[];
  q: string;
  drop: string[];
  shop?: string;
}
export interface Found {
  q: string;
  rest: string;
  fixed: { from: string; to: string } | null;
  chips: FindChip[];
  sort: FindSort;
  total: number;
  items: MarketItem[];
  next: number | null;
  shops: MarketShop[];
  near: NearRow[];
  others: { total: number; items: MarketItem[] } | null;
  allShops: boolean;
}
export interface FilterGroup {
  key: string;
  label: Both;
  values: { key: string; label: Both; items: number; hex?: string }[];
}
export interface FindFilters {
  total: number;
  groups: FilterGroup[];
  /** Santim. */
  price: { min: number; max: number } | null;
  sale: number;
  rated: number;
  verified: number;
  stock: number;
}
export interface Suggestions {
  words: string[];
  category: { key: string; label: Both; icon: string; items: number; words: string | null } | null;
  items: MarketItem[];
  shops: MarketShop[];
}
export interface FindStart {
  popular: string[];
  looked: MarketItem[];
}
export interface FindCategory {
  key: string;
  label: Both;
  icon: string;
  items: number;
  photo: string | null;
}
export interface FindHome {
  categories: FindCategory[];
  drops: MarketItem[];
}

const YES_NO = ["sale", "rated", "verified", "stock"] as const;
export type YesNo = (typeof YES_NO)[number];

/** A search: words, and the filters chosen beside them. */
export interface Look extends Record<YesNo, boolean> {
  q: string;
  /** "colour:white", "size:42" … */
  tags: string[];
  /** Whole ETB. */
  min: number | null;
  max: number | null;
  sort: FindSort | null;
  /** The words exactly as typed, mistakes and all. */
  exact: boolean;
  /** What a photo looks like, as the server wrote it (POST /find/photo). */
  v: string | null;
}
export const NO_LOOK: Look = {
  q: "",
  tags: [],
  min: null,
  max: null,
  sale: false,
  rated: false,
  verified: false,
  stock: false,
  sort: null,
  exact: false,
  v: null,
};
/** As long as the server reads. */
export const MOST_LETTERS = 80;

const birr = (v: string | null) => (v && /^\d{1,9}$/.test(v) ? Number(v) : null);

export function readLook(text: string | null | undefined): Look {
  const p = new URLSearchParams(text ?? "");
  return {
    q: (p.get("q") ?? "").slice(0, MOST_LETTERS),
    tags: (p.get("f") ?? "").split(",").filter((t) => /^[a-z]+:.+$/.test(t)),
    min: birr(p.get("min")),
    max: birr(p.get("max")),
    sale: p.get("sale") === "1",
    rated: p.get("rated") === "1",
    verified: p.get("verified") === "1",
    stock: p.get("stock") === "1",
    sort: SORTS.find((s) => s === p.get("sort")) ?? null,
    exact: p.get("exact") === "1",
    v: /^[\w-]{512}$/.test(p.get("v") ?? "") ? p.get("v") : null,
  };
}

/** Always in the same order, so the same search is the same text. "" when nothing is asked. */
export function writeLook(look: Partial<Look>): string {
  const p = new URLSearchParams();
  const q = look.q?.replace(/\s+/g, " ").trim().slice(0, MOST_LETTERS);
  if (q) p.set("q", q);
  if (look.tags?.length) p.set("f", [...new Set(look.tags)].join(","));
  if (look.min != null) p.set("min", String(look.min));
  if (look.max != null) p.set("max", String(look.max));
  for (const k of YES_NO) if (look[k]) p.set(k, "1");
  if (look.sort && look.sort !== "best") p.set("sort", look.sort);
  if (look.exact && q) p.set("exact", "1");
  if (look.v) p.set("v", look.v);
  return p.toString();
}

const isYesNo = (group: string): group is YesNo => (YES_NO as readonly string[]).includes(group);

/** The search with this filter taken off, whether it was chosen or read from the words. */
export function withoutChip(look: Look, chip: FindChip): Look {
  if (chip.without !== undefined) return { ...look, q: chip.without, exact: false };
  if (chip.group === "price") return { ...look, min: null, max: null };
  if (isYesNo(chip.group)) return { ...look, [chip.group]: false };
  return { ...look, tags: look.tags.filter((t) => t !== `${chip.group}:${chip.key}`) };
}

/**
 * The same search with what was read from its words as chosen filters ("white shoes under 5000" →
 * "shoes", white, up to 5,000), which is what the Filters page changes. The word that names the
 * category stays a word.
 */
export function chosenLook(look: Look, found: Pick<Found, "rest" | "chips"> | null): Look {
  if (!found) return look;
  const next: Look = { ...look, q: found.rest, tags: [...look.tags] };
  for (const c of found.chips) {
    if (c.without === undefined || c.group === "cat") continue;
    if (c.group === "price") {
      next.min = c.min == null ? null : Math.round(c.min / 100);
      next.max = c.max == null ? null : Math.round(c.max / 100);
    } else if (isYesNo(c.group)) next[c.group] = true;
    else if (!next.tags.includes(`${c.group}:${c.key}`)) next.tags.push(`${c.group}:${c.key}`);
  }
  return next;
}

/** How many filters are on, for the number beside "Filters". */
export const filtersOn = (look: Look) =>
  look.tags.length + (look.min !== null || look.max !== null ? 1 : 0) + YES_NO.filter((k) => look[k]).length;

export function chipText(c: FindChip): string {
  const f = tf();
  if (c.group !== "price") return say(c.label);
  if (c.min != null && c.max != null)
    return c.min === c.max ? etb(c.min) : `${etb(c.min)} – ${amount(c.max)}`;
  return c.max != null ? f.upTo(etb(c.max)) : c.min != null ? f.fromPrice(etb(c.min)) : say(c.label);
}

/** One of the closest rows' "See all": its words, without the filters it gave up. */
export function nearLook(look: Look, row: NearRow): Look {
  const next: Look = { ...look, q: row.q, exact: false, sort: null };
  next.tags = look.tags.filter((t) => !row.drop.includes(t.slice(0, t.indexOf(":"))));
  for (const g of row.drop) {
    if (g === "price") next.min = next.max = null;
    if (isYesNo(g)) next[g] = false;
  }
  return next;
}

/** What an alert is saved with (POST /alerts). The price is kept apart, so it can be changed there. */
export interface AlertFind {
  q: string;
  f: string;
  minPrice: number | null;
  sale: boolean;
}
export function alertFor(
  look: Look,
  chips: FindChip[],
): { label: string; price: number | null; find: AlertFind } {
  const price = chips.find((c) => c.group === "price");
  const inBirr = (v: number | null | undefined) => (v == null ? null : Math.ceil(v / 100));
  const q = price?.without ?? look.q;
  // Chosen filters are not in the words: named after them ("Shoes, red, size 46").
  const chosen = chips.filter((c) => c.without === undefined && c.group !== "price").map(chipText);
  // The price has its own field there.
  const words = q || null;
  const label = [words, ...chosen]
    .filter((x): x is string => !!x)
    .map((x, i) => (i === 0 ? upper(x) : /^[A-Z][a-z]/.test(x) ? lower(x) : x))
    .join(", ");
  return {
    label: cut(label || (price ? chipText(price) : ""), 60),
    price: inBirr(price?.max),
    find: { q, f: look.tags.join(","), minPrice: inBirr(price?.min), sale: look.sale },
  };
}
// "iphone 13" stays as it is: "Iphone 13" looks wrong.
const upper = (s: string) => (/^i[a-z]/.test(s) ? s : s.charAt(0).toUpperCase() + s.slice(1));
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const cut = (s: string, most: number) => (s.length <= most ? s : `${s.slice(0, most - 1).trimEnd()}…`);

/** The typed part of a suggestion, which shows bold: ["sne", "akers"]; nothing when it was fixed. */
export function typedPart(text: string, typed: string): [string, string] {
  const start = typed.trim().toLowerCase().replace(/\s+/g, " ");
  return start && text.toLowerCase().startsWith(start)
    ? [text.slice(0, start.length), text.slice(start.length)]
    : ["", text];
}

// ── The price slider: few things are dear and many cheap, so its steps grow with the price ──

export const PRICE_STEPS = 100;
/** The price (whole ETB) at a place from 0 to PRICE_STEPS, rounded as people say prices. */
export function priceAt(place: number, min: number, max: number): number {
  if (place <= 0) return min;
  if (place >= PRICE_STEPS) return max;
  const low = Math.max(min, 1);
  const raw = low * (Math.max(max, low) / low) ** (place / PRICE_STEPS);
  const ten = 10 ** Math.max(0, Math.floor(Math.log10(raw)) - 1);
  return Math.min(max, Math.max(min, Math.round(raw / ten) * ten));
}
export function placeOf(price: number, min: number, max: number): number {
  const low = Math.max(min, 1);
  if (price <= min || max <= low) return 0;
  if (price >= max) return PRICE_STEPS;
  return Math.round((Math.log(Math.max(price, low) / low) / Math.log(max / low)) * PRICE_STEPS);
}

// ── The Search tab opens where it was left, as on an iPhone. Kept for this visit only ──

const last = new Map<string, string>();
/** In a shop, or ("") in every shop. */
export const lastLook = (code = "") => last.get(code) || undefined;
export const setLastLook = (look: string, code = "") => void last.set(code, look);

// ── Recent searches: on this phone only, apart for each Telegram account ──

const MOST_RECENT = 8;
const recentKey = (userId: number) => `find:recent:${userId}`;
export function recentSearches(userId: number): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(recentKey(userId)) ?? "[]");
    return Array.isArray(list)
      ? list.filter((x): x is string => typeof x === "string" && !!x).slice(0, MOST_RECENT)
      : [];
  } catch {
    return [];
  }
}
export function rememberSearch(userId: number, q: string) {
  const words = q.replace(/\s+/g, " ").trim().slice(0, MOST_LETTERS);
  if (words.length < 2) return;
  const same = words.toLowerCase();
  const list = [words, ...recentSearches(userId).filter((x) => x.toLowerCase() !== same)];
  try {
    localStorage.setItem(recentKey(userId), JSON.stringify(list.slice(0, MOST_RECENT)));
  } catch {
    // A phone that keeps nothing: the list is simply empty next time.
  }
}
export function forgetSearches(userId: number) {
  try {
    localStorage.removeItem(recentKey(userId));
  } catch {
    // Nothing was kept.
  }
}

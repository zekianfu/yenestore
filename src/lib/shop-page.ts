import { newKey } from "./form-key";
/** The shop's own front page: what the editor and the buyers' page share (owner-cms, 2 Jan 2027). */
import type { ProductCard } from "./api";

export type Opens =
  { to: "part"; id: string } | { to: "product"; id: string } | { to: "category"; id: number } | null;

interface Base {
  id: string;
  on: boolean;
}
export interface BannerWords {
  photo: string | null;
  title: string;
  sub: string;
  opens: Opens;
}
export type Part =
  | (Base & { kind: "line"; text: string })
  | (Base & { kind: "banner"; from: string | null; until: string | null } & BannerWords)
  | (Base & { kind: "collection"; title: string; items: string[] })
  | (Base & { kind: "new" })
  | (Base & { kind: "best" })
  | (Base & { kind: "faq"; items: Array<{ q: string; a: string }> })
  | (Base & { kind: "about"; text: string; photo: string | null });
export type PartKind = Part["kind"];

export const LOOK_KEYS = ["genna", "timket", "fasika"] as const;
export type LookKey = (typeof LOOK_KEYS)[number];
export type Look = BannerWords & { from: string; until: string };
export const LOOK_COLOUR: Record<LookKey, string> = {
  genna: "#D70015",
  timket: "#1E7B34",
  fasika: "#C2410C",
};

export interface PageDoc {
  parts: Part[];
  looks: Partial<Record<LookKey, Look>>;
}

/** A part as buyers get it, photos as addresses and lists filled in. */
export type ShownPart =
  | { id: string; kind: "line"; text: string }
  | { id: string; kind: "banner"; photo: string | null; title: string; sub: string; opens: Opens }
  | { id: string; kind: "collection" | "new" | "best"; title: string; items: ProductCard[]; more: boolean }
  | { id: string; kind: "faq"; items: Array<{ q: string; a: string }> }
  | { id: string; kind: "about"; text: string; photo: string | null };

export interface PageEditor extends PageDoc {
  version: number;
  /** The draft is not what buyers see yet. */
  changed: boolean;
  published: boolean;
  /** Holiday looks come with the shop's plan. */
  tools: boolean;
  photos: Record<string, string | null>;
  front: { accent: string | null; parts: ShownPart[] };
}

/** How many of each part a page may hold (the server checks the same). */
const MOST: Record<PartKind, number> = {
  line: 1,
  banner: 4,
  collection: 6,
  new: 1,
  best: 1,
  faq: 1,
  about: 1,
};
const MAX_PARTS = 15;

/** The kinds of part there is still room for. */
export function canAdd(parts: Part[]): PartKind[] {
  if (parts.length >= MAX_PARTS) return [];
  return (Object.keys(MOST) as PartKind[]).filter((k) => parts.filter((p) => p.kind === k).length < MOST[k]);
}

export function newPart(kind: PartKind, taken: string[]): Part {
  // By chance, not counted: two people adding a banner at the same moment get two banners.
  let id: string = kind;
  while (taken.includes(id) || (id === kind && MOST[kind] > 1)) id = `${kind}-${newKey().slice(0, 8)}`;
  const base = { id, on: true };
  switch (kind) {
    case "line":
      return { ...base, kind, text: "" };
    case "banner":
      return { ...base, kind, photo: null, title: "", sub: "", opens: null, from: null, until: null };
    case "collection":
      return { ...base, kind, title: "", items: [] };
    case "faq":
      return { ...base, kind, items: [] };
    case "about":
      return { ...base, kind, text: "", photo: null };
    default:
      return { ...base, kind };
  }
}

/** Nothing to show in it yet: buyers wouldn't see it even when it is on. */
export function isEmpty(p: Part): boolean {
  switch (p.kind) {
    case "line":
      return !p.text.trim();
    case "banner":
      return !p.photo && !p.title.trim();
    case "collection":
      return p.items.length === 0;
    case "faq":
      return !p.items.some((i) => i.q.trim() && i.a.trim());
    case "about":
      return !p.text.trim() && !p.photo;
    default:
      return false;
  }
}

/** The page with this part changed, or added after the last one of its kind (a new banner goes first). */
export function putPart(parts: Part[], part: Part): Part[] {
  if (parts.some((p) => p.id === part.id)) return parts.map((p) => (p.id === part.id ? part : p));
  const last = parts.map((p) => p.kind).lastIndexOf(part.kind);
  const at =
    last >= 0
      ? last + 1
      : part.kind === "collection"
        ? parts.map((p) => p.kind).lastIndexOf("banner") + 1
        : parts.length;
  return [...parts.slice(0, at), part, ...parts.slice(at)];
}

/** Moves one part up or down the page. */
export function movePart<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || to >= list.length) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** Banners and collections that lead to a part which is taken away lead nowhere. */
export function dropPart(doc: PageDoc, id: string): PageDoc {
  const clear = <T extends BannerWords>(b: T): T =>
    b.opens?.to === "part" && b.opens.id === id ? { ...b, opens: null } : b;
  const looks: PageDoc["looks"] = {};
  for (const k of LOOK_KEYS) if (doc.looks[k]) looks[k] = clear(doc.looks[k]);
  return {
    parts: doc.parts.filter((p) => p.id !== id).map((p) => (p.kind === "banner" ? clear(p) : p)),
    looks,
  };
}

// ── Days ────────────────────────────────────────────────────

/** "2026-12-30T08:00" in Addis Ababa, for the phone's own day-and-time box. */
export function toBox(iso: string | null): string {
  if (!iso) return "";
  return new Date(new Date(iso).getTime() + 3 * 3600_000).toISOString().slice(0, 16);
}
export function fromBox(v: string): string | null {
  const at = v ? new Date(`${v}:00+03:00`) : null;
  return at && !Number.isNaN(at.getTime()) ? at.toISOString() : null;
}

const day = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
/** Orthodox Easter (Fasika), by the Julian calendar, as a day of the Gregorian one. */
function fasika(year: number): Date {
  const d = (19 * (year % 19) + 15) % 30;
  const e = (2 * (year % 4) + 4 * (year % 7) - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const dayOf = ((d + e + 114) % 31) + 1;
  // The Julian calendar is 13 days behind until the year 2100.
  return new Date(day(year, month, dayOf).getTime() + 13 * 86400_000);
}
const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export function holiday(key: LookKey, year: number): Date {
  if (key === "genna") return day(year, 1, 7);
  if (key === "timket") return day(year, 1, leap(year) ? 20 : 19);
  return fasika(year);
}

/** From eight days before the holiday, 8 in the morning, until the night after it. */
export function lookDays(key: LookKey, now = Date.now()): { from: string; until: string } {
  const year = new Date(now).getUTCFullYear();
  for (const y of [year, year + 1]) {
    const at = holiday(key, y).getTime();
    const until = at + 86400_000 - 3 * 3600_000;
    if (until > now)
      return {
        from: new Date(at - 8 * 86400_000 + 5 * 3600_000).toISOString(),
        until: new Date(until).toISOString(),
      };
  }
  throw new Error("no next holiday");
}

/** The same parts and looks, whatever order the server wrote their fields in and spaces it tidied. */
export function samePage(a: PageDoc, b: PageDoc): boolean {
  const plain = (d: PageDoc) =>
    JSON.stringify([d.parts, d.looks], (_, v: unknown) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : 1)))
        : typeof v === "string"
          ? v.trim().replace(/\s+/g, " ")
          : v,
    );
  return plain(a) === plain(b);
}

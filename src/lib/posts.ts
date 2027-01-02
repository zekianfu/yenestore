/** "From your posts" (2 Jan 2027): what the server sends, and the small rules of the pages. */
export type Needs = "price" | "prices" | "name" | "same" | "photo";
export interface PostMark {
  kind: "name" | "price" | "size" | "left";
  from: number;
  to: number;
}
export interface PostItem {
  id: number;
  name: string;
  priceSantim: number | null;
  sizes: string[];
  categoryId: number | null;
  pieces: number | null;
  /** The name of the shop's item it looks like. */
  sameAs: string | null;
  /** Null: ready. */
  needs: Needs | null;
  postedAt: string | null;
  photos: { key: string; url: string | null }[];
}
export interface PostList {
  on: boolean;
  selling: boolean;
  bot: string;
  categories: { id: number; name: string }[];
  takesSizes: boolean;
  counted: boolean;
  maxPhotos: number;
  /** Another one from "posts/count" means the list changed. */
  version: string;
  items: PostItem[];
}
/** The post itself comes only with the item that is open. */
export interface PostWords {
  words: string;
  marks: PostMark[];
}
export type Tab = "ready" | "needs";

export const inTab = (items: PostItem[], tab: Tab) =>
  items.filter((i) => (i.needs === null) === (tab === "ready"));

/** The post as written, cut at its marks. Marks that overlap or run past the end are left out. */
export function pieces(words: string, marks: PostMark[]): { text: string; kind: PostMark["kind"] | null }[] {
  const out: { text: string; kind: PostMark["kind"] | null }[] = [];
  let at = 0;
  for (const m of [...marks].sort((a, b) => a.from - b.from)) {
    if (m.from < at || m.to <= m.from || m.to > words.length) continue;
    if (m.from > at) out.push({ text: words.slice(at, m.from), kind: null });
    out.push({ text: words.slice(m.from, m.to), kind: m.kind });
    at = m.to;
  }
  if (at < words.length) out.push({ text: words.slice(at), kind: null });
  return out;
}

/** "S, M , l,M" → S, M, l. Amharic commas count too. */
export function sizesFrom(text: string): string[] {
  const out: string[] = [];
  for (const part of text.split(/[,፣،;/\n]+/)) {
    const s = part.trim().replace(/\s+/g, " ").slice(0, 30);
    if (s && !out.some((x) => x.toLowerCase() === s.toLowerCase())) out.push(s);
  }
  return out.slice(0, 12);
}

/** The item after this one in the same part of the list, or the first that was skipped before it. */
export function nextId(items: PostItem[], tab: Tab, id: number, seen: ReadonlySet<number>): number | null {
  const at = items.findIndex((i) => i.id === id);
  const rest = [...items.slice(at + 1), ...items.slice(0, Math.max(0, at))];
  return inTab(rest, tab).find((i) => !seen.has(i.id))?.id ?? null;
}

/** The server makes this many at a time. */
export const AT_ONCE = 50;
export function chunks<T>(list: T[], size = AT_ONCE): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Ticks taken off, kept while the app is open, so looking at one item doesn't put them back. */
const off = new Map<string, Set<number>>();
export const unticked = (code: string): ReadonlySet<number> => off.get(code) ?? new Set();
export const keepUnticked = (code: string, ids: Set<number>) => void off.set(code, ids);

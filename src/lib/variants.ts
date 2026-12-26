/** Pure helpers for the product editor's price-and-stock rows (tested in variants.test.ts). */

export interface Row {
  id?: number;
  price: string;
  /** The price before a discount, as typed. Empty means no discount. */
  was?: string;
  stock: string;
  /** Stock the editor loaded, sent back so a change made meanwhile is never overwritten. */
  seen?: number;
  held: number;
}

export const SEP = "\u0001";
/** Rows are keyed by their option values, case-insensitive, in the order of the options used. */
export const keyOf = (values: string[]) => values.map((v) => v.toLowerCase()).join(SEP);

export function combos(lists: string[][]): string[][] {
  return lists.reduce<string[][]>((acc, list) => acc.flatMap((c) => list.map((v) => [...c, v])), [[]]);
}

/**
 * Typed price → santim; null if it isn't a usable price. "78,000" and "1,250,000" are thousands;
 * "78,50" and "78.50" are decimals (many phone keypads show a comma).
 */
export function toSantim(text: string): number | null {
  let s = text.replace(/\s/g, "");
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) s = s.replace(/,/g, "");
  else s = s.replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  if (n <= 0 || n > 1_000_000_000) return null;
  return Math.round(n * 100);
}
export const fromSantim = (s: number) => String(s / 100);

/**
 * When an option starts or stops being used, every row's key changes. Carry the rows over, so
 * existing versions keep their id, price and stock (giving a phone sold by storage its first
 * colour must not switch off every version it already has). When two rows become one, a row on
 * screen wins over a hidden one, and both win over rows of values the owner removed (kept only
 * so a re-added value gets its version back). A hidden key never hides a row on screen.
 */
export function remapRows(
  rows: Record<string, Row>,
  hidden: Set<string>,
  onScreen: Set<string>,
  fromUsed: string[],
  toUsed: string[],
  fill: Record<string, string>,
): { rows: Record<string, Row>; hidden: Set<string> } {
  const move = (k: string) => {
    const parts = fromUsed.length === 0 ? [] : k.split(SEP);
    const byName = Object.fromEntries(fromUsed.map((n, i) => [n, parts[i]!]));
    return toUsed.map((n) => byName[n] ?? fill[n]!.toLowerCase()).join(SEP);
  };
  const rank = (k: string) => (onScreen.has(k) ? 0 : hidden.has(k) ? 1 : 2);
  const next: Record<string, Row> = {};
  const shownKeys = new Set<string>();
  const entries = Object.entries(rows).sort(([a], [b]) => rank(a) - rank(b));
  // Every combination on screen counts, typed into or not (a new product, or one put back with
  // "+" has no row yet), so a stale hidden key can never hide it.
  for (const k of onScreen) shownKeys.add(move(k));
  for (const [k, row] of entries) {
    const nk = move(k);
    if (!(nk in next)) next[nk] = row;
  }
  return { rows: next, hidden: new Set([...hidden].map(move).filter((k) => !shownKeys.has(k))) };
}

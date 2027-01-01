/**
 * Products like a spreadsheet: changing many prices by one rule, and reading an Excel or CSV file.
 * An .xlsx file is a zip of XML files; only what a list of items needs is read.
 */
import type { StockItem } from "./owner";

// ── Changing prices together ─────────────────────────────────

export interface PriceRule {
  way: "up" | "down";
  by: "percent" | "etb";
  /** Percent, or whole birr. */
  amount: number;
  /** Round to the nearest 1, 5, 10 or 50 birr. */
  round: number;
}

/** The new price in santim; null when the rule would bring it to nothing. */
export function newPrice(santim: number, r: PriceRule): number | null {
  const sign = r.way === "up" ? 1 : -1;
  const raw = r.by === "percent" ? santim * (1 + (sign * r.amount) / 100) : santim + sign * r.amount * 100;
  const step = r.round * 100;
  const out = Math.round(Math.round(raw) / step) * step;
  return out > 0 ? out : null;
}

// ── Reading a file ───────────────────────────────────────────

type Grid = string[][];

const unescape = (s: string) =>
  s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex?: string, dec?: string, name?: string) => {
    if (hex) return String.fromCodePoint(parseInt(hex, 16));
    if (dec) return String.fromCodePoint(Number(dec));
    return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[name!] ?? all;
  });
/** All the text in a cell or shared string; phonetic hints (rPh) aren't part of it. */
const textIn = (xml: string) =>
  [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)]
    .map((m) => unescape(m[1]!))
    .join("");

/** "B12" → 1 */
function columnOf(ref: string): number {
  let n = 0;
  for (const c of /^[A-Z]+/.exec(ref)?.[0] ?? "A") n = n * 26 + c.charCodeAt(0) - 64;
  return n - 1;
}

const MAX_LINES = 20_000;
export function gridFromXml(sheet: string, shared: string): Grid {
  const strings = [...shared.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map((m) => textIn(m[1]!));
  const grid: Grid = [];
  for (const row of sheet.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    // Empty lines are left out of the file, so each line says its own number.
    const number = Number(/\br="(\d+)"/.exec(row[1]!)?.[1] ?? 0);
    while (number <= MAX_LINES && grid.length < number - 1) grid.push([]);
    const cells: string[] = [];
    for (const c of (row[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const at = /\br="([A-Z]+\d+)"/.exec(c[1]!)?.[1];
      const type = /\bt="(\w+)"/.exec(c[1]!)?.[1];
      const inside = c[2] ?? "";
      const v = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(inside)?.[1] ?? "";
      const text =
        type === "s" ? (strings[Number(v)] ?? "") : type === "inlineStr" ? textIn(inside) : unescape(v);
      const n = at ? columnOf(at) : cells.length;
      if (n < 200) cells[n] = text;
    }
    grid.push(Array.from(cells, (x) => (x ?? "").trim()));
  }
  return grid;
}

const MAX_FILE = 5_000_000;
const MAX_INSIDE = 30_000_000;

async function unpack(data: Uint8Array): Promise<string> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    // A small file can hide a huge one.
    if (size > MAX_INSIDE) throw new Error("too big");
    parts.push(value);
  }
  return new Blob(parts as BlobPart[]).text();
}

/** The files inside a zip, by name. */
function zipEntries(b: Uint8Array): Map<string, () => Promise<string>> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let end = b.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip");
  const out = new Map<string, () => Promise<string>>();
  let at = v.getUint32(end + 16, true);
  for (let i = v.getUint16(end + 10, true); i > 0 && v.getUint32(at, true) === 0x02014b50; i--) {
    const method = v.getUint16(at + 10, true);
    const size = v.getUint32(at + 20, true);
    const nameLength = v.getUint16(at + 28, true);
    const local = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(b.subarray(at + 46, at + 46 + nameLength));
    out.set(name, async () => {
      const from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const data = b.subarray(from, from + size);
      return method === 0 ? new TextDecoder().decode(data) : unpack(data);
    });
    at += 46 + nameLength + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return out;
}

export function gridFromCsv(text: string): Grid {
  const clean = text.replace(/^\uFEFF/, "");
  const first = clean.slice(0, clean.search(/\r?\n|$/));
  const mark = [",", ";", "\t"].sort((a, b) => first.split(b).length - first.split(a).length)[0]!;
  const rows: Grid = [[]];
  let cell = "";
  let quoted = false;
  const put = () => {
    rows[rows.length - 1]!.push(cell.trim());
    cell = "";
  };
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (clean[i + 1] === '"') cell += clean[++i];
      else quoted = false;
    } else if (c === '"' && cell.trim() === "") {
      cell = "";
      quoted = true;
    } else if (c === mark) put();
    else if (c === "\n") {
      put();
      rows.push([]);
    } else if (c !== "\r") cell += c;
  }
  put();
  return rows;
}

/** The first sheet of an Excel file, or a CSV file, as rows of text. */
export async function readFile(file: File): Promise<Grid> {
  if (file.size > MAX_FILE) throw new Error("too big");
  const b = new Uint8Array(await file.arrayBuffer());
  if (!(b[0] === 0x50 && b[1] === 0x4b)) return gridFromCsv(new TextDecoder().decode(b));
  const inside = zipEntries(b);
  const sheets = [...inside.keys()]
    .filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
    .sort((x, y) => Number(/\d+/.exec(x)) - Number(/\d+/.exec(y)));
  const first = inside.get(sheets[0] ?? "");
  if (!first) throw new Error("no sheet");
  return gridFromXml(await first(), (await inside.get("xl/sharedStrings.xml")?.()) ?? "");
}

// ── What a file would change ─────────────────────────────────

const HEADS = {
  id: ["number", "ቁጥር"],
  name: ["item", "name", "product", "item name", "product name", "ዕቃ", "እቃ", "ስም", "ምርት"],
  price: ["price", "selling price", "price (etb)", "ዋጋ", "የመሸጫ ዋጋ"],
  cost: ["costs you", "cost", "buying price", "cost (etb)", "የመግዣ ዋጋ", "ወጪ"],
  stock: ["in stock", "stock", "quantity", "qty", "ክምችት", "ብዛት"],
  category: ["category", "ምድብ"],
} as const;
/** In our own file only, beside the number. */
const OPTIONS_HEAD = ["options"];
type Head = keyof typeof HEADS;

/**
 * "ETB 3,200.50" → 320050 santim; null for an empty box; NaN for anything else. A comma means
 * thousands only where thousands go: "1200,50" is 1200.50, as everywhere in the app (toSantim).
 */
export function santimOf(s: string): number | null {
  let t = s.replace(/etb|birr|ብር|\s/gi, "");
  if (t === "") return null;
  t = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, "") : t.replace(",", ".");
  return /^\d+(\.\d+)?$/.test(t) ? Math.round(Number(t) * 100) : NaN;
}
const countOf = (s: string): number | null => {
  const t = s.replace(/[,\s]/g, "");
  if (t === "") return null;
  return /^\d+(\.0+)?$/.test(t) ? Number(t) : NaN;
};
const plain = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

export interface SheetChange {
  variantId: number;
  priceSantim?: number;
  costSantim?: number | null;
  /** Undo only: the crossed-out price a mistaken price took away. */
  wasPriceSantim?: number;
  onHand?: number;
  onHandSeen?: number;
}
export interface FileItem {
  name: string;
  priceSantim: number;
  costSantim?: number;
  onHand: number;
  category?: string;
}
export interface FilePlan {
  changes: SheetChange[];
  fresh: FileItem[];
  /** Lines that couldn't be read, by their number in the file. */
  bad: Array<{ line: number; name: string }>;
  counts: { price: number; cost: number; stock: number };
}

/**
 * Compares a file with the shop's items. A line is an item of the shop when its number (from our
 * own file) or its name matches; any other line with a name and a price is a new item. An item
 * with sizes or colours needs its number, because several lines share its name.
 */
export function planFile(grid: Grid, items: StockItem[], costs: boolean): FilePlan | null {
  const headAt = grid.findIndex((row) => {
    const names = row.map(plain);
    const has = (h: Head) => names.some((n) => (HEADS[h] as readonly string[]).includes(n));
    return has("name") && (has("price") || has("cost") || has("stock"));
  });
  if (headAt < 0) return null;
  const at = Object.fromEntries(
    (Object.keys(HEADS) as Head[]).map((h) => [
      h,
      grid[headAt]!.findIndex((c) => (HEADS[h] as readonly string[]).includes(plain(c))),
    ]),
  ) as Record<Head, number>;
  // The number means our item only in our own file; someone's own list may just number its lines.
  if (!grid[headAt]!.some((c) => OPTIONS_HEAD.includes(plain(c)))) at.id = -1;
  const byId = new Map(items.map((i) => [String(i.variantId), i]));
  const byName = new Map<string, StockItem[]>();
  for (const i of items) byName.set(plain(i.name), [...(byName.get(plain(i.name)) ?? []), i]);

  const plan: FilePlan = { changes: [], fresh: [], bad: [], counts: { price: 0, cost: 0, stock: 0 } };
  const seen = new Set<string>();
  grid.slice(headAt + 1).forEach((row, n) => {
    const cell = (h: Head) => (at[h] < 0 ? "" : (row[at[h]] ?? ""));
    const name = cell("name").trim().replace(/\s+/g, " ");
    const line = headAt + n + 2;
    if (!name && !cell("id")) return;
    const bad = () => plan.bad.push({ line, name: name || cell("id") });
    const price = santimOf(cell("price"));
    const cost = costs ? santimOf(cell("cost")) : null;
    const stock = countOf(cell("stock"));
    if (Number.isNaN(price) || Number.isNaN(cost) || Number.isNaN(stock) || price === 0) return void bad();
    const named = byName.get(plain(name)) ?? [];
    const item = byId.get(cell("id").replace(/\.0+$/, "")) ?? (named.length === 1 ? named[0] : undefined);
    const key = item ? `#${item.variantId}` : plain(name);
    if (seen.has(key)) return void bad();
    seen.add(key);
    if (item) {
      const c: SheetChange = { variantId: item.variantId };
      if (price !== null && price !== item.priceSantim) c.priceSantim = price;
      if (cost !== null && cost !== item.costSantim) c.costSantim = cost;
      if (stock !== null && stock !== item.onHand) {
        c.onHand = stock;
        c.onHandSeen = item.onHand;
      }
      if (c.priceSantim !== undefined) plan.counts.price++;
      if (c.costSantim !== undefined) plan.counts.cost++;
      if (c.onHand !== undefined) plan.counts.stock++;
      if (Object.keys(c).length > 1) plan.changes.push(c);
      return;
    }
    if (named.length > 1 || cell("id") || price === null || name.length < 2 || name.length > 120)
      return void bad();
    plan.fresh.push({
      name,
      priceSantim: price,
      ...(cost === null ? {} : { costSantim: cost }),
      onHand: stock ?? 0,
      ...(cell("category") ? { category: cell("category").slice(0, 60) } : {}),
    });
  });
  return plan;
}

/** The same plan without touching stock. */
export const withoutStock = (changes: SheetChange[]): SheetChange[] =>
  changes
    .map(({ onHand: _h, onHandSeen: _s, ...c }) => c)
    .filter((c) => c.priceSantim !== undefined || c.costSantim !== undefined);

export const inGroups = <T>(list: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

// ── Sales by week ────────────────────────────────────────────

export interface Bar {
  from: string;
  to: string;
  santim: number;
}
/** Up to 14 days stay days; longer ranges become weeks counted from the first day, and a long one months. */
export function bars(days: Array<{ day: string; santim: number }>): {
  by: "day" | "week" | "month";
  list: Bar[];
} {
  const by = days.length <= 14 ? "day" : days.length <= 92 ? "week" : "month";
  const list: Bar[] = [];
  days.forEach((d, i) => {
    const fresh =
      by === "day" ||
      (by === "week" ? i % 7 === 0 : i === 0 || d.day.slice(0, 7) !== days[i - 1]!.day.slice(0, 7));
    if (fresh) list.push({ from: d.day, to: d.day, santim: d.santim });
    else {
      const last = list[list.length - 1]!;
      last.to = d.day;
      last.santim += d.santim;
    }
  });
  return { by, list };
}

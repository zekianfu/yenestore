import { describe, expect, it } from "vitest";
import type { StockItem } from "./owner";
import {
  bars,
  gridFromCsv,
  gridFromXml,
  inGroups,
  newPrice,
  planFile,
  readFile,
  santimOf,
  withoutStock,
} from "./sheet";

const item = (variantId: number, name: string, over: Partial<StockItem> = {}): StockItem => ({
  variantId,
  publicId: `p${variantId}`,
  name,
  options: [],
  photo: null,
  priceSantim: 90_000,
  wasPriceSantim: null,
  costSantim: 48_000,
  shown: true,
  hiddenByYeneStore: false,
  onHand: 22,
  held: 0,
  left: 22,
  sold30: 0,
  low: false,
  slow: false,
  ...over,
});

describe("changing prices together", () => {
  it("raises and lowers, rounded", () => {
    expect(newPrice(90_000, { way: "up", by: "percent", amount: 10, round: 10 })).toBe(99_000);
    expect(newPrice(85_000, { way: "up", by: "percent", amount: 7, round: 5 })).toBe(91_000);
    expect(newPrice(85_000, { way: "down", by: "etb", amount: 50, round: 1 })).toBe(80_000);
  });
  it("never makes an item free", () => {
    expect(newPrice(4_000, { way: "down", by: "etb", amount: 50, round: 1 })).toBeNull();
    expect(newPrice(1_000, { way: "down", by: "percent", amount: 90, round: 10 })).toBeNull();
  });
});

describe("reading a file", () => {
  it("reads CSV with quotes, and with ; or tabs", () => {
    expect(gridFromCsv('\uFEFFItem,Price\r\n"Shirt, white","3,200"\r\n"5"" belt",90')).toEqual([
      ["Item", "Price"],
      ["Shirt, white", "3,200"],
      ['5" belt', "90"],
    ]);
    expect(gridFromCsv("Item;Price\nNetela;900")[1]).toEqual(["Netela", "900"]);
  });
  it("reads shared and inline text, skipped cells and escaped letters", () => {
    const sheet = `<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Price &amp; more</t></is></c></row><row r="2"/><row r="3"><c r="B3" s="2"><v>12.5</v></c></row></sheetData>`;
    expect(
      gridFromXml(sheet, "<sst><si><r><t>It</t></r><r><t xml:space='preserve'>em</t></r></si></sst>"),
    ).toEqual([["Item", "", "Price & more"], [], ["", "12.5"]]);
    // Excel leaves empty lines out: the line numbers still match what the owner sees.
    expect(
      gridFromXml(`<row r="1"><c r="A1"><v>1</v></c></row><row r="4"><c r="A4"><v>4</v></c></row>`, ""),
    ).toEqual([["1"], [], [], ["4"]]);
  });
  it("reads a comma as thousands only where thousands go", () => {
    expect(santimOf("ETB 3,200.50")).toBe(320_050);
    expect(santimOf("1,250,000")).toBe(125_000_000);
    expect(santimOf("1200,50")).toBe(120_050);
    expect(santimOf("99,5")).toBe(9_950);
    expect(santimOf("1,2,3")).toBeNaN();
    expect(santimOf("")).toBeNull();
  });
  it("a list of theirs with numbered lines never changes an item by its line number", () => {
    const plan = planFile(
      [
        ["Number", "Item", "Price"],
        ["1", "Sugar", "50"],
        ["2", "Netela", "950"],
      ],
      [item(1, "Habesha kemis"), item(7, "Netela")],
      true,
    );
    expect(plan!.changes).toEqual([{ variantId: 7, priceSantim: 95_000 }]);
    expect(plan!.fresh.map((f) => f.name)).toEqual(["Sugar"]);
  });
  it("opens a real .xlsx", async () => {
    const text = new TextEncoder();
    const zip = async (t: string) =>
      new Uint8Array(
        await new Response(
          new Blob([t]).stream().pipeThrough(new CompressionStream("deflate-raw")),
        ).arrayBuffer(),
      );
    /** A zip record: little-endian numbers as [place, bytes, value]. */
    const record = (size: number, put: Array<[number, 2 | 4, number]>) => {
      const v = new DataView(new ArrayBuffer(size));
      for (const [at, bytes, n] of put)
        if (bytes === 2) v.setUint16(at, n, true);
        else v.setUint32(at, n, true);
      return new Uint8Array(v.buffer);
    };
    const files: Array<[string, string]> = [
      ["xl/worksheets/sheet1.xml", `<row><c r="A1" t="inlineStr"><is><t>ዕቃ</t></is></c></row>`],
      ["xl/other.xml", "<x/>"],
    ];
    const head: BlobPart[] = [];
    const list: BlobPart[] = [];
    let at = 0;
    for (const [name, inside] of files) {
      const data = await zip(inside);
      const n = text.encode(name);
      head.push(
        record(30, [
          [0, 4, 0x04034b50],
          [8, 2, 8],
          [26, 2, n.length],
        ]),
        n,
        data,
      );
      list.push(
        record(46, [
          [0, 4, 0x02014b50],
          [10, 2, 8],
          [20, 4, data.length],
          [28, 2, n.length],
          [42, 4, at],
        ]),
        n,
      );
      at += 30 + n.length + data.length;
    }
    const end = record(22, [
      [0, 4, 0x06054b50],
      [10, 2, files.length],
      [16, 4, at],
    ]);
    expect(await readFile(new File([...head, ...list, end], "a.xlsx"))).toEqual([["ዕቃ"]]);
  });
});

describe("what a file would change", () => {
  const shop = [
    item(1, "Netela"),
    item(2, "Shoes", { options: ["41"] }),
    item(3, "Shoes", { options: ["42"] }),
  ];
  const plan = (rows: string[][], costs = true) => planFile(rows, shop, costs)!;
  const head = ["Number", "Item", "Options", "Price", "Costs you", "In stock"];

  it("finds items by number or by name, and only what changed", () => {
    const p = plan([head, ["1", "Netela", "", "900", "480", "22"], ["3", "Shoes", "42", "1,000", "", "20"]]);
    expect(p.changes).toEqual([{ variantId: 3, priceSantim: 100_000, onHand: 20, onHandSeen: 22 }]);
    expect(p.counts).toEqual({ price: 1, cost: 0, stock: 1 });
    expect(
      plan([
        ["Name", "Price"],
        [" netela ", "ETB 950"],
      ]).changes,
    ).toEqual([{ variantId: 1, priceSantim: 95_000 }]);
  });
  it("takes new items, and points at lines it can't use", () => {
    const p = plan([
      ["My list"],
      head,
      ["", "Belt", "", "500", "300", "4"],
      ["", "Belt", "", "500", "300", "4"],
      ["", "Shoes", "", "500", "", ""],
      ["", "Hat", "", "abc", "", ""],
      ["99", "Gone", "", "10", "", ""],
      ["", "", "", "", "", ""],
    ]);
    expect(p.fresh).toEqual([{ name: "Belt", priceSantim: 50_000, costSantim: 30_000, onHand: 4 }]);
    expect(p.bad.map((b) => b.line)).toEqual([4, 5, 6, 7]);
  });
  it("leaves costs alone for people who can't see them", () => {
    expect(plan([head, ["1", "Netela", "", "900", "1", "22"]], false).changes).toEqual([]);
  });
  it("says when it isn't a list of items", () => {
    expect(planFile([["hello"], ["world"]], shop, true)).toBeNull();
  });
  it("can leave stock alone", () => {
    expect(
      withoutStock([
        { variantId: 1, onHand: 3, onHandSeen: 2 },
        { variantId: 2, priceSantim: 5, onHand: 3, onHandSeen: 2 },
      ]),
    ).toEqual([{ variantId: 2, priceSantim: 5 }]);
  });
});

describe("sales bars", () => {
  const days = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      day: new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10),
      santim: 100,
    }));
  it("goes by day, week or month, and loses nothing", () => {
    expect(bars(days(7)).by).toBe("day");
    const month = bars(days(31));
    expect(month.by).toBe("week");
    expect(month.list.map((b) => b.santim)).toEqual([700, 700, 700, 700, 300]);
    expect(month.list[4]).toMatchObject({ from: "2026-12-29", to: "2026-12-31" });
    const year = bars(days(120));
    expect(year.by).toBe("month");
    expect(year.list.reduce((a, b) => a + b.santim, 0)).toBe(12_000);
  });
  it("splits a long list", () => {
    expect(inGroups([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});

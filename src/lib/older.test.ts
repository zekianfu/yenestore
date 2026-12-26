import { describe, expect, it } from "vitest";
import { appendOlder, joinOlder } from "./older";

const ids = (from: number, to: number) => {
  const out: { id: number }[] = [];
  for (let i = from; i >= to; i--) out.push({ id: i });
  return out;
};

describe("joining older rows after the first page moved", () => {
  it("keeps the row that fell off the first page", () => {
    // First page was 60..51, older rows 50..41. One new order: the first page is now 61..52,
    // and 51 is on neither. The page read again after 52 brings it back.
    const joined = joinOlder(ids(51, 42), ids(50, 41), 10, false);
    expect(joined.rows.map((r) => r.id)).toEqual(ids(51, 41).map((r) => r.id));
    expect(joined.done).toBe(false);
  });

  it("never repeats a row", () => {
    const joined = joinOlder(ids(51, 42), ids(50, 31), 10, true);
    const got = joined.rows.map((r) => r.id);
    expect(new Set(got).size).toBe(got.length);
    expect(got).toEqual(ids(51, 31).map((r) => r.id));
    expect(joined.done).toBe(true);
  });

  it("drops the older rows when the page doesn't reach them", () => {
    // Many orders came in at once: the page read again ends above the rows already loaded.
    const joined = joinOlder(ids(80, 71), ids(50, 41), 10, true);
    expect(joined.rows.map((r) => r.id)).toEqual(ids(80, 71).map((r) => r.id));
    expect(joined.done).toBe(false);
  });

  it("a short page is the end of the list", () => {
    const joined = joinOlder(ids(51, 48), ids(50, 41), 10, false);
    expect(joined.rows.map((r) => r.id)).toEqual([51, 50, 49, 48]);
    expect(joined.done).toBe(true);
  });
});

describe("adding a Show older page", () => {
  it("follows on from the last row on screen", () => {
    const next = appendOlder(ids(50, 41), ids(40, 31), 41, 10)!;
    expect(next.rows.map((r) => r.id)).toEqual(ids(50, 31).map((r) => r.id));
    expect(next.done).toBe(false);
    // The first Show older: nothing loaded yet, the page follows the first page.
    expect(appendOlder([], ids(40, 38), 41, 10)).toEqual({ rows: ids(40, 38), done: true });
  });

  it("drops a page asked for before the rows were joined again", () => {
    // Asked after row 201, but meanwhile the older rows were replaced by 250..201's newer page.
    expect(appendOlder(ids(250, 241), ids(100, 91), 101, 10)).toBeNull();
    // Nothing is hidden and no id shows twice: the caller keeps what it had.
    expect(appendOlder(ids(50, 46), ids(45, 41), 41, 10)).toBeNull();
    // The older rows were cleared meanwhile (the tab was tapped): an empty list must not take a
    // page asked for after row 51, or rows 100..51 would be missing above it.
    expect(appendOlder([], ids(50, 41), 51, 10, false)).toBeNull();
  });
});

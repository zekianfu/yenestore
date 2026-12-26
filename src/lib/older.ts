/**
 * Rows loaded by "Show older" sit under the first page. When the first page moves (a new order
 * came in, or one left the tab), a row can fall between the two. This joins a page read again
 * from the first page's new end with the older rows already loaded, without a gap.
 *
 * Lists are newest first (highest id first); `size` is the server's page size.
 */
export function joinOlder<T extends { id: number }>(
  page: T[],
  old: T[],
  size: number,
  oldDone: boolean,
): { rows: T[]; done: boolean } {
  // A short page reached the end of the list: everything older is in it.
  if (page.length < size) return { rows: page, done: true };
  const low = page[page.length - 1]!.id;
  const top = old[0]?.id;
  // The page stops above the rows already loaded: what lies between is unknown, so they go.
  if (top === undefined || low > top) return { rows: page, done: false };
  return { rows: [...page, ...old.filter((o) => o.id < low)], done: oldDone };
}

/**
 * Adds a page asked for by "Show older" under the older rows already loaded. `askedAfter` is the
 * id of the last row on screen when the page was asked for. If the loaded rows changed while the
 * page was on its way (they were joined again after the first page moved), the page no longer
 * follows on from them: null says to drop it, and the next tap asks again from the right place.
 *
 * `unchanged` is false when the older rows were cleared or joined again since the page was asked
 * for (the tab was tapped, the first page moved). Checking the last row alone would miss the case
 * where they were cleared: an empty list would take any page, leaving a hole above it.
 */
export function appendOlder<T extends { id: number }>(
  kept: T[],
  page: T[],
  askedAfter: number,
  size: number,
  unchanged = true,
): { rows: T[]; done: boolean } | null {
  if (!unchanged) return null;
  const tail = kept[kept.length - 1]?.id;
  if (tail !== undefined && tail !== askedAfter) return null;
  return { rows: [...kept, ...page], done: page.length < size };
}

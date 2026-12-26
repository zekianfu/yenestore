/** Dates for the owner's "Pause shop" page. Shops run on Addis Ababa time (UTC+3, no summer time). */
const ADDIS_MS = 3 * 3_600_000;
const DAY_MS = 86_400_000;

/** The Addis calendar day ("2026-12-28") a moment falls on. */
export function addisDay(ms: number): string {
  return new Date(ms + ADDIS_MS).toISOString().slice(0, 10);
}

/** The day an ISO moment falls on in Addis. */
export function dayOf(iso: string): string {
  return addisDay(new Date(iso).getTime());
}

/** What the server is sent: the start of the chosen day in Addis, or null for "until I open it". */
export function untilFor(day: string): string | null {
  return day ? `${day}T00:00:00+03:00` : null;
}

/**
 * The first and last days the owner may pick: tomorrow, and 89 days ahead (the server allows 90).
 * The server wants the reopening at least 10 minutes away, so in the last 10 minutes of a day
 * the first day offered is the day after tomorrow.
 */
export function pauseRange(now = Date.now()): { min: string; max: string } {
  return { min: addisDay(now + DAY_MS + 10 * 60_000), max: addisDay(now + 89 * DAY_MS) };
}

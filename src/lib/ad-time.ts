/** Ad times (adtimes.png): plain helpers with no imports, so the word lists can use them too. */

export type AdUnit = "minutes" | "hours" | "days";
export const AD_UNITS: AdUnit[] = ["minutes", "hours", "days"];
export const UNIT_MINUTES: Record<AdUnit, number> = { minutes: 1, hours: 60, days: 1440 };
/** A chosen start up to this long ago is still taken by the server (it then starts on approval). */
export const START_GRACE_MS = 10 * 60_000;
/** The server's limits on one ad's length: 15 minutes to 90 days. */
export const MIN_AD_MINUTES = 15;
export const MAX_AD_MINUTES = 90 * 1440;

/** A length in the biggest whole unit: 1440 → 1 day, 360 → 6 hours, 90 → 90 minutes. */
export function splitLength(minutes: number): { n: number; unit: AdUnit } {
  if (minutes % 1440 === 0) return { n: minutes / 1440, unit: "days" };
  if (minutes % 60 === 0) return { n: minutes / 60, unit: "hours" };
  return { n: minutes, unit: "minutes" };
}

const ADDIS_MS = 3 * 3600_000;

/** A date ("2027-01-01") and time ("18:00") typed as Addis Ababa time, as an exact moment; null if not valid. */
export function addisIso(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const d = new Date(`${date}T${time}:00+03:00`);
  if (Number.isNaN(d.getTime())) return null;
  // A day that doesn't exist (30 Feb) must not slide into the next month.
  const back = addisParts(d);
  return back.date === date && back.time === time ? d.toISOString() : null;
}

/** A moment as Addis Ababa date and time, for the date and time boxes. */
export function addisParts(at: Date | string): { date: string; time: string } {
  const s = new Date(new Date(at).getTime() + ADDIS_MS).toISOString();
  return { date: s.slice(0, 10), time: s.slice(11, 16) };
}

/** The next whole hour at least `aheadMs` from now: a start to offer by default. */
export function nextHour(now: number = Date.now(), aheadMs = 30 * 60_000): Date {
  const h = 3600_000;
  return new Date(Math.ceil((now + aheadMs) / h) * h);
}

/** Time left until `end`, in whole days, hours and minutes (never below one minute). */
export function timeLeft(end: string, now: number = Date.now()): { d: number; h: number; m: number } {
  const mins = Math.max(1, Math.ceil((new Date(end).getTime() - now) / 60_000));
  return { d: Math.floor(mins / 1440), h: Math.floor((mins % 1440) / 60), m: mins % 60 };
}

/** Dates for the super admin's Reports page. Every day is an Addis Ababa day (UTC+3 all year). */

export type Preset = "today" | "week" | "month" | "lastMonth";
export interface DateRange {
  from: string;
  to: string;
}

const ADDIS_OFFSET_MS = 3 * 3600_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const shift = (day: string, days: number) =>
  iso(new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000));

/** Today in Addis Ababa, "2026-12-25". */
export function addisToday(now = new Date()): string {
  return iso(new Date(now.getTime() + ADDIS_OFFSET_MS));
}

export function presetRange(p: Preset, now = new Date()): DateRange {
  const today = addisToday(now);
  const first = `${today.slice(0, 8)}01`;
  switch (p) {
    case "today":
      return { from: today, to: today };
    case "week":
      return { from: shift(today, -6), to: today };
    case "month":
      return { from: first, to: today };
    case "lastMonth": {
      const end = shift(first, -1);
      return { from: `${end.slice(0, 8)}01`, to: end };
    }
  }
}

/** Which ready choice these dates are, if any. */
export function presetOf(r: DateRange, now = new Date()): Preset | null {
  const all: Preset[] = ["today", "week", "month", "lastMonth"];
  return (
    all.find((p) => {
      const x = presetRange(p, now);
      return x.from === r.from && x.to === r.to;
    }) ?? null
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-25" → "25 Dec"; with the month unit, "Dec 2026". */
export function dayLabel(day: string, unit: "day" | "month" = "day"): string {
  const [y, m, d] = day.split("-").map(Number);
  return unit === "month" ? `${MONTHS[m! - 1]} ${y}` : `${d} ${MONTHS[m! - 1]}`;
}

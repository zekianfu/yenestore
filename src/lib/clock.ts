import { t, dateLocale } from "./i18n";
import { ta } from "./i18n-auctions";

/** The server's clock against this phone's, so a wrong phone clock never shows a wrong time left. */
export const clockGap = (serverNow: string) => Date.parse(serverNow) - Date.now();

const two = (n: number) => String(n).padStart(2, "0");

/** Time left as the pictures show it: "01:42:10", "08:14" in the last hour, "1 day" above a day. */
export function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  if (h >= 24) return leftWords(ms);
  const rest = `${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
  return h ? `${two(h)}:${rest}` : rest;
}

/** The same in words, for lists that don't tick: "1 day", "22 hours", "40 minutes". */
export function leftWords(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60_000));
  const am = ta().now !== "Now";
  const n = (x: number, one: string, many: string, a: string) =>
    am ? `${x} ${a}` : `${x} ${x === 1 ? one : many}`;
  if (m >= 1440) return n(Math.floor(m / 1440), "day", "days", "ቀን");
  if (m >= 60) return n(Math.floor(m / 60), "hour", "hours", "ሰዓት");
  return n(Math.max(1, m), "minute", "minutes", "ደቂቃ");
}

/** "today, 20:00", "tomorrow, 20:00" or "6 Jan, 20:00" in Addis Ababa. */
export function soonAt(iso: string, now: number = Date.now()): string {
  const day = (d: number) => new Date(d).toLocaleDateString("en-CA", { timeZone: "Africa/Addis_Ababa" });
  const at = Date.parse(iso);
  const time = new Date(at).toLocaleTimeString("en-GB", {
    timeZone: "Africa/Addis_Ababa",
    hour: "2-digit",
    minute: "2-digit",
  });
  const am = ta().now !== "Now";
  if (day(at) === day(now)) return `${am ? t().today : "today"}, ${time}`;
  if (day(at) === day(now + 86_400_000)) return `${am ? "ነገ" : "tomorrow"}, ${time}`;
  return `${new Date(at).toLocaleDateString(dateLocale(), { timeZone: "Africa/Addis_Ababa", day: "numeric", month: "short" })}, ${time}`;
}

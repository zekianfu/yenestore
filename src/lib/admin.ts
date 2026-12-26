import { dateLocale, t } from "./i18n";

/** Shared by the super admin pages. */

/** Chip colour for an order's status, the same as the shop's own order list. */
export const orderChip = (s: string) =>
  s === "delivered" ? "ok" : s === "cancelled" ? "no" : s === "new" ? "ac" : "wa";

/** "+251911000007" → "0911 000 007". Masked or other numbers are shown as they are. */
export function localPhone(p: string | null | undefined): string {
  if (!p) return "–";
  return /^\+251[79]\d{8}$/.test(p) ? `0${p.slice(4, 7)} ${p.slice(7, 10)} ${p.slice(10)}` : p;
}

/** "10:14" today, "Yesterday", else "24 Dec", in Addis Ababa time. */
export function shortWhen(iso: string | null): string {
  if (!iso) return "";
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Africa/Addis_Ababa" });
  const d = new Date(iso);
  const now = new Date();
  if (day(d) === day(now))
    return d.toLocaleTimeString(dateLocale(), {
      timeZone: "Africa/Addis_Ababa",
      hourCycle: "h23",
      hour: "2-digit",
      minute: "2-digit",
    });
  if (day(d) === day(new Date(now.getTime() - 86_400_000))) return t().yesterday;
  return d.toLocaleDateString(dateLocale(), {
    timeZone: "Africa/Addis_Ababa",
    day: "numeric",
    month: "short",
  });
}

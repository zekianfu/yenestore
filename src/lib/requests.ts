import { language, t } from "./i18n";
import type { PriceUnit } from "./kinds";
import { etb } from "./money";

/** Buyer requests to "ask the seller" shops (cars, rentals, houses), shared by their pages. */

export interface RequestRow {
  id: number;
  productId: string;
  productName: string;
  photo: string | null;
  priceSantim: number;
  priceUnit: PriceUnit;
  message: string | null;
  from: string | null;
  to: string | null;
  visit: string | null;
  days: number | null;
  totalSantim: number | null;
  status: "new" | "handled";
  createdAt: string;
  buyer?: { name: string | null; phone: string | null };
}

/** "ETB 4,500 a day". */
export function priceWithUnit(santim: number, unit: PriceUnit | undefined): string {
  const w = t();
  return `${etb(santim)}${unit === "day" ? w.unitDay : unit === "month" ? w.unitMonth : ""}`;
}

/** A day "2027-01-02" as "Sat 2 Jan". */
function dayLabel(day: string): string {
  const d = new Date(`${day}T12:00:00+03:00`);
  return d.toLocaleDateString(language() === "am" ? "am-ET" : "en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Africa/Addis_Ababa",
  });
}

/** The dates line of a request: "Fri 2 Jan → Sun 4 Jan · 3 days · ETB 13,500", or the visit day. */
export function requestDates(
  r: Pick<RequestRow, "from" | "to" | "visit" | "days" | "totalSantim">,
): string | null {
  const w = t();
  if (r.from && r.to)
    return [
      `${dayLabel(r.from)} → ${dayLabel(r.to)}`,
      r.days ? w.nDays(r.days) : null,
      r.totalSantim ? etb(r.totalSantim) : null,
    ]
      .filter(Boolean)
      .join(" · ");
  if (r.visit) return `${w.visitOn}: ${dayLabel(r.visit)}`;
  return null;
}

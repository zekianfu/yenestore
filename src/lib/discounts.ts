/** A shop's discount codes: what the server sends, and how one is said in a line. */
import { tp } from "./i18n-page";
import { amount } from "./money";
import { dayOnly } from "./owner";

export interface DiscountCode {
  id: number;
  code: string;
  percent: number | null;
  amountSantim: number | null;
  minSantim: number;
  endsAt: string | null;
  maxUses: number | null;
  oncePerBuyer: boolean;
  followersOnly: boolean;
  active: boolean;
  uses: number;
  givenSantim: number;
  /** Working for buyers right now. */
  on: boolean;
}
export interface CodesPage {
  tools: boolean;
  codes: DiscountCode[];
}

export const offSays = (c: Pick<DiscountCode, "percent" | "amountSantim">) =>
  c.percent ? tp().offPercent(c.percent) : tp().offAmount(amount(c.amountSantim ?? 0));

/** "GENNA10 · 10% off · 12 uses" */
export const codeSays = (c: DiscountCode) => [c.code, offSays(c), tp().nUses(c.uses, null)].join(" · ");

/** The last day of a code, said as a day: it ends at midnight, so the day before that. */
export const lastDay = (endsAt: string) =>
  dayOnly(new Date(Date.parse(endsAt) + 3 * 3600_000 - 1000).toISOString().slice(0, 10));

/** A code works until the end of the chosen day in Addis. */
export const endOfDay = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00+03:00`) + 86_400_000).toISOString();

/** What a code takes off these items: the server's own rule (whole birr, always something to pay). */
export function discountOf(c: Pick<DiscountCode, "percent" | "amountSantim">, subtotalSantim: number) {
  const off = c.percent ? Math.floor((subtotalSantim * c.percent) / 100 / 100) * 100 : (c.amountSantim ?? 0);
  return Math.max(0, Math.min(off, subtotalSantim - 100));
}

/** What the owner's money pages get from the server (1 Jan 2027). */
import { dateLocale } from "./i18n";
import { addisToday } from "./report-dates";

export type Period = "today" | "week" | "month" | "dates";
export type PaidWith = "cash" | "telebirr" | "bank";
export const CATEGORIES = [
  "rent",
  "salaries",
  "riders",
  "packaging",
  "ads",
  "phone",
  "tax",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Totals {
  ordersSantim: number;
  orders: number;
  shopSalesSantim: number;
  shopSales: number;
  salesSantim: number;
  expensesSantim: number;
  byCategory: Array<{ category: Category; santim: number }>;
  /** Only for those who may see the profit. */
  costSantim?: number;
  itemsNoCost?: number;
  profitSantim?: number;
}
export interface HomeData {
  today: string;
  seesProfit: boolean;
  canEdit: boolean;
  now: Totals;
  days: Array<{ day: string; santim: number }>;
  newOrders: number;
  riding: { count: number; santim: number };
  low: { count: number; names: string[] };
  late: { name: string | null; people: number; santim: number };
  closedToday: { diffSantim: number } | null;
}
export interface MoneyData {
  range: { from: string; to: string };
  seesProfit: boolean;
  now: Totals;
  prev: Totals | null;
  credit: { people: number; owedSantim: number };
}
export interface EntryRow {
  what: "order" | "shop_sale" | "expense" | "sale" | "stock";
  id: number;
  day: string;
  santim: number;
  category: Category | null;
  note: string | null;
  paidWith: string;
  hasReceipt: boolean;
  everyMonth: boolean;
  items: number | null;
  /** When it was written down; `day` is the day it counts for. */
  at: string;
  /** Who wrote it down; null for an order. */
  by: string | null;
}
export interface CreditPerson {
  id: number;
  name: string;
  phone: string | null;
  owesSantim: number;
  lateSantim: number;
  lateSince: string | null;
  nextDue: string | null;
  canRemind: boolean;
  remindedAt: string | null;
}
export interface CreditData {
  owedSantim: number;
  lateSantim: number;
  paidBackSantim: number;
  people: CreditPerson[];
  latest: Array<{
    id: number;
    personId: number;
    name: string;
    kind: "given" | "paid";
    amountSantim: number;
    day: string;
  }>;
}
export interface CreditMove {
  id: number;
  kind: "given" | "paid";
  amountSantim: number;
  day: string;
  dueDay: string | null;
  saleId: number | null;
  note: string | null;
}
export interface StockItem {
  variantId: number;
  publicId: string;
  name: string;
  options: string[];
  photo: string | null;
  priceSantim: number;
  wasPriceSantim: number | null;
  costSantim?: number | null;
  shown: boolean;
  hiddenByYeneStore: boolean;
  onHand: number;
  held: number;
  left: number;
  sold30: number;
  low: boolean;
  slow: boolean;
}
export interface StockData {
  seesProfit: boolean;
  canEdit: boolean;
  items: StockItem[];
  worth: { sellSantim: number; paidSantim?: number; noCost?: number };
}
export interface DayClosing {
  day: string;
  expectedSantim: number;
  countedSantim: number;
  diffSantim: number;
  openingSantim: number;
  note: string | null;
  closedByName: string | null;
}
export interface DayData {
  today: string;
  now: {
    lastDay: string | null;
    openingSantim: number;
    cashOrdersSantim: number;
    cashSalesSantim: number;
    cashCreditSantim: number;
    paidOutSantim: number;
  };
  closed: DayClosing | null;
  earlier: DayClosing[];
}
export interface MoneySettings {
  managersSeeProfit: boolean;
  eveningSummary: boolean;
  weeklySummary: boolean;
  lowStockAlerts: boolean;
}

const at = (day: string) => new Date(`${day}T12:00:00+03:00`);
const zone = { timeZone: "Africa/Addis_Ababa" } as const;
/** "Wed 30 Dec" */
export const dayShort = (day: string) =>
  at(day).toLocaleDateString(dateLocale(), { ...zone, weekday: "short", day: "numeric", month: "short" });
/** "30 Dec" */
export const dayOnly = (day: string) =>
  at(day).toLocaleDateString(dateLocale(), { ...zone, day: "numeric", month: "short" });
export const weekday = (day: string, style: "short" | "long" = "short") =>
  at(day).toLocaleDateString(dateLocale(), { ...zone, weekday: style });
export const daysFrom = (day: string, by: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** How a number changed, in whole percent; null when there is nothing fair to compare with. */
export function changePct(now: number, before: number | undefined): number | null {
  if (before === undefined || before <= 0) return null;
  return Math.round(((now - before) / before) * 100);
}
/** What is kept from one sale of an item: the amount, and its share of the price. */
export function kept(price: number, cost: number): { santim: number; pct: number } {
  return { santim: price - cost, pct: Math.round(((price - cost) / price) * 100) };
}

/** When somebody promised to pay: a week, two, a month, a chosen day, or no day. */
export type Due = "week" | "two" | "month" | "none";
export const dueDay = (due: Due): string | null =>
  due === "none" ? null : daysFrom(addisToday(), { week: 7, two: 14, month: 30 }[due]);

/** Who is taking goods to pay later: someone already in the book, or a new name and phone. */
export interface Buyer {
  id: number | null;
  name: string;
  phone: string;
}
export const noBuyer: Buyer = { id: null, name: "", phone: "" };
export const buyerReady = (b: Buyer) => b.id !== null || b.name.trim().length > 1;
export const buyerBody = (b: Buyer) =>
  b.id !== null ? { id: b.id } : { name: b.name, phone: b.phone.trim() || null };

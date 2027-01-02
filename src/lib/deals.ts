/** What the server answers about wholesale prices, Deals day, and Share and earn. */
import { useEffect, useState } from "react";
import type { MarketItem, PayMethod, PayTo } from "./api";
import { dateLocale } from "./i18n";

// ── Wholesale prices ─────────────────────────────────────────

export interface Step {
  qty: number;
  /** Taken off the normal price of each piece. */
  offSantim: number;
}
export interface WholesalePage {
  item: { publicId: string; name: string; photo: string | null };
  lowSantim: number;
  highSantim: number;
  versions: number;
  /** Null for people who may not see costs, or when the cost isn't written down. */
  costSantim: number | null;
  steps: Step[];
  together: boolean;
  only: boolean;
  maxQty: number;
  on: boolean;
  allowed: boolean;
  takesOrders: boolean;
  canChange: boolean;
}
export interface QuoteLine {
  variantId: number;
  productPublicId: string;
  productName: string;
  qty: number;
  unitSantim: number;
  normalSantim: number;
  kind: "deal" | "wholesale" | null;
  next: { qty: number; unitSantim: number } | null;
  atLeast: number | null;
  pieces: number;
  maxQty: number;
}
export interface Quote {
  lines: QuoteLine[];
  subtotalSantim: number;
  /** What a discount code works on: lines at their normal price. */
  codeSantim: number;
}
export interface WholesaleItem extends MarketItem {
  steps: Array<{ qty: number; unitSantim: number }>;
}

/** The step a number of pieces reaches. */
export const stepAt = (steps: Step[], qty: number): Step | null =>
  steps.reduce<Step | null>((best, s) => (qty >= s.qty ? s : best), null);

/**
 * The steps that can be had at this normal price, as the server counts them: a cheap version, or a
 * price lowered later, can leave less than one birr after the step.
 */
export const stepsAt = (steps: Step[], priceSantim: number): Step[] =>
  steps.filter((s) => priceSantim - s.offSantim >= 1_00);

// ── Deals day ────────────────────────────────────────────────

export interface DealDay {
  id: number;
  nameEn: string;
  nameAm: string;
  startsAt: string;
  endsAt: string;
  minPercent: number;
  maxItems: number;
  topSantim: number;
  topPlaces: number;
}
export type DayState = "coming" | "running" | "over" | "cancelled";
export interface DealCard extends MarketItem {
  top: boolean;
  sold: number;
  of: number;
}
export interface DealsPage {
  /** The server's own time: the phone's clock may be wrong. */
  now: string;
  day: (DealDay & { running: boolean }) | null;
  items: DealCard[];
  types: Array<{ type: string; n: number }>;
  more: boolean;
  reminded: boolean;
}
export interface DealItem {
  id: number;
  publicId: string;
  name: string;
  photo: string | null;
  status: "waiting" | "approved" | "declined" | "withdrawn";
  note: string | null;
  /** Not shown to buyers now: the shop isn't open, or hid the item. */
  hidden: boolean;
  top: "yes" | "checking" | null;
  /** Prices are known only since then, when that is less than 30 days. */
  knownSince: string | null;
  sold: number;
  prices: Array<{
    variantId: number;
    options: string[];
    priceSantim: number;
    fromSantim: number;
    normalSantim: number;
    percent: number;
  }>;
  shop: { id: number; code: string; name: string };
}
export interface ShopDays {
  now: string;
  on: boolean;
  allowed: boolean;
  takesOrders: boolean;
  canPay: boolean;
  days: Array<DealDay & { state: DayState; waiting: number; approved: number }>;
}
export interface ShopDealDay {
  now: string;
  on: boolean;
  allowed: boolean;
  takesOrders: boolean;
  canPay: boolean;
  day: DealDay & { state: DayState; cancelNote: string | null };
  topLeft: number;
  payTo: PayTo;
  methods: PayMethod[];
  items: DealItem[];
}
export interface DealChoice {
  publicId: string;
  name: string;
  photo: string | null;
  left: number;
  knownSince: string | null;
  variants: Array<{
    id: number;
    options: string[];
    priceSantim: number;
    lowestSantim: number;
    /** The highest price that is discount enough. */
    mostSantim: number;
  }>;
}
export interface AdminDay extends DealDay {
  state: DayState;
  tell: boolean;
  cancelNote: string | null;
  waiting: number;
  approved: number;
}

// ── Share and earn ───────────────────────────────────────────

export interface MyPayout {
  phone: string | null;
  telebirr: string | null;
  banned: boolean;
}
export interface EarnPage {
  now: string;
  on: boolean;
  allowed: boolean;
  takesOrders: boolean;
  active: boolean;
  percent: number;
  everything: boolean;
  items: Array<{ publicId: string; name: string; photo: string | null }>;
  stoppedAt: string | null;
  payWithinDays: number;
  example: { name: string; priceSantim: number; costSantim: number | null } | null;
  toPay: Array<{ ref: number; name: string; orders: number; amountSantim: number; payBy: string }>;
  payouts: Array<{
    id: number;
    name: string;
    amountSantim: number;
    saidAt: string;
    answer: "got" | "no" | null;
  }>;
  month: { orders: number; people: number; toPaySantim: number };
}
export interface PayPage {
  ref: number;
  name: string;
  amountSantim: number;
  lines: Array<{ name: string; orders: number; amountSantim: number }>;
  telebirr: string | null;
  payBy: string | null;
  payWithinDays: number;
}
export interface MyEarnings {
  now: string;
  on: boolean;
  payout: MyPayout;
  toBePaidSantim: number;
  notReadySantim: number;
  paidSantim: number;
  shops: Array<{
    code: string;
    name: string;
    logoUrl: string | null;
    accentColor: string;
    closed: boolean;
    orders: number;
    amountSantim: number;
    payBy: string;
  }>;
  saidPaid: Array<{
    id: number;
    amountSantim: number;
    saidAt: string;
    hasReceipt: boolean;
    shop: { code: string; name: string; logoUrl: string | null; accentColor: string };
  }>;
  items: Array<{
    publicId: string;
    code: string;
    name: string;
    photo: string | null;
    shopType: string;
    opened: number;
    delivered: number;
    onWay: number;
    amountSantim: number;
  }>;
}

// ── Time ─────────────────────────────────────────────────────

/** Milliseconds left until `end`, counted from the server's `now`, never from the phone's clock. */
export function useLeft(now: string | undefined, end: string | undefined): number {
  const total = now && end ? Math.max(0, Date.parse(end) - Date.parse(now)) : 0;
  const key = `${now}|${end}`;
  const [gone, setGone] = useState({ key, ms: 0 });
  useEffect(() => {
    const from = performance.now();
    const id = setInterval(() => setGone({ key, ms: performance.now() - from }), 1000);
    return () => clearInterval(id);
  }, [key]);
  return Math.max(0, total - (gone.key === key ? gone.ms : 0));
}

/** "9 Jan" in Addis Ababa. */
export const shortDay = (iso: string) =>
  new Date(iso).toLocaleDateString(dateLocale(), {
    timeZone: "Africa/Addis_Ababa",
    day: "numeric",
    month: "short",
  });

import type { PayMethod, PayTo, PaymentStatus } from "./api";
import { language } from "./i18n";
import { uploadTo } from "./photo";

/**
 * Selling one thing without a shop, questions, problems with an order and an item's reviews
 * (1 January 2027): the shapes the server answers with, and the small rules of their pages.
 */
export interface Both {
  en: string;
  am: string;
}
/** The server's words in the language of the page. */
export const say = (b: Both) => (language() === "am" ? b.am : b.en);

export const CONDITIONS = ["new", "like_new", "good", "used", "parts"] as const;
export type Condition = (typeof CONDITIONS)[number];
export const ID_KINDS = ["kebele", "fayda", "passport"] as const;
export type IdKind = (typeof ID_KINDS)[number];

export interface ThingCard {
  id: string;
  name: string;
  priceSantim: number;
  talks: boolean;
  category: string;
  condition: Condition;
  area: Both;
  photo: string | null;
}
export interface ThingList {
  things: ThingCard[];
  next: number | null;
  kinds: Array<{ key: string; label: Both; count: number }>;
  total: number;
}
interface ThingFull extends ThingCard {
  kind: Both;
  photos: string[];
  description: string | null;
  hasPhone: boolean;
  at: string;
  endsAt: string | null;
  seller: { name: string; since: string; sold: number };
}
export interface ThingPage extends ThingFull {
  own: boolean;
  /** Its page on the website, for sharing. */
  link: string;
  question: number | null;
}
export type ThingStatus = "unpaid" | "waiting" | "live" | "ended" | "sold" | "declined" | "removed";
export interface MyThing extends ThingCard {
  status: ThingStatus;
  note: string | null;
  endsAt: string | null;
  opened: number;
  extra: boolean;
}
export interface SellPage {
  phone: boolean;
  id: {
    status: "none" | "waiting" | "approved" | "ask" | "declined";
    kind: IdKind | null;
    note: string | null;
    checkedAt: string | null;
    againAt: string | null;
  };
  free: number;
  used: number;
  feeSantim: number;
  pay: { methods: PayMethod[]; to: PayTo };
  days: number;
  things: Array<
    MyThing & { questions: number; payment: { status: PaymentStatus; note: string | null } | null }
  >;
}
export interface OwnThing extends MyThing {
  areaKey: string;
  description: string | null;
  showPhone: boolean;
  photos: Array<{ key: string; url: string | null }>;
}
export interface SellChoices {
  kinds: Array<{ key: string; label: Both; icon: string }>;
  areas: Array<{ key: string; label: Both }>;
}

export const thingPhoto = (kind: "thing" | "fee" | "id", file: File) =>
  uploadTo("/sell/photo", file, { kind });

/** Whether one more thing has to be paid for, and whether it is possible at all. */
export function placeFor(p: Pick<SellPage, "free" | "used" | "feeSantim" | "pay">): "free" | "fee" | "full" {
  if (p.used < p.free) return "free";
  return p.feeSantim > 0 && p.pay.methods.length > 0 ? "fee" : "full";
}

/** Whole days until something ends, never under 0. */
export const daysLeft = (iso: string, now = Date.now()) =>
  Math.max(0, Math.ceil((Date.parse(iso) - now) / 86_400_000));

// ── Questions ────────────────────────────────────────────────

export type QuestionKind = "item" | "thing" | "auction";
/** What a first question is about; `shop` is the shop's code for an item. */
export interface QuestionAbout {
  kind: QuestionKind;
  id: string;
  shop?: string;
  name: string;
  photo: string | null;
  who: string;
}
export interface ThreadRow {
  id: number;
  kind: QuestionKind;
  name: string;
  photo: string | null;
  who: string;
  side: "buyer" | "seller";
  last: string;
  at: string;
  waiting: boolean;
  unread: boolean;
}
export interface Thread extends ThreadRow {
  shop: string | null;
  publicId: string | null;
  stopped: "buyer" | "seller" | null;
  canWrite: boolean;
  canPublish: boolean;
  messages: Array<{
    id: number;
    mine: boolean;
    body: string;
    at: string;
    public: boolean;
    by: string | null;
  }>;
}
export interface ThreadPage {
  threads: ThreadRow[];
  next: number | null;
  waiting?: number;
}

// ── An item's reviews and shown answers ──────────────────────

export interface ItemTalk {
  count: number;
  average: number | null;
  reviews: Array<{
    id: number;
    rating: number;
    body: string | null;
    photos: string[];
    name: string;
    createdAt: string;
    reply: string | null;
    repliedAt: string | null;
  }>;
  nextAfter: number | null;
  answers: Array<{ id: number; question: string; answer: string; at: string }>;
  question: number | null;
}

// ── Problem with my order ────────────────────────────────────

export const PROBLEM_REASONS = ["wrong", "broken", "missing", "other"] as const;
export type ProblemReason = (typeof PROBLEM_REASONS)[number];
export const PROBLEM_ANSWERS = ["replace", "refund", "explain"] as const;
export type ProblemAnswer = (typeof PROBLEM_ANSWERS)[number];
export interface Problem {
  id: number;
  reason: ProblemReason;
  body: string | null;
  /** How many photos; each is fetched with the session. */
  photos: number;
  status: "open" | "answered" | "team" | "solved" | "closed";
  answer: ProblemAnswer | null;
  answerNote: string | null;
  answeredAt: string | null;
  teamAt: string | null;
  /** From when the buyer may ask Yene Store to look; null when that is over. */
  teamFrom: string | null;
  outcome: string | null;
  closedAt: string | null;
  at: string;
}
export interface OrderProblem {
  problem: Problem | null;
  canTell: boolean;
}
export interface ShopProblem extends Problem {
  orderNumber: number;
  buyerName: string;
  items: Array<{ name: string; qty: number }>;
}
export interface TeamProblemRow extends Problem {
  orderNumber: number;
  shop: string;
  buyer: string;
}
export interface TeamProblem extends Problem {
  orderNumber: number;
  orderStatus: string;
  deliveredAt: string | null;
  totalSantim: number;
  phone: string | null;
  shop: { id: number; name: string; code: string };
  buyer: string;
  items: Array<{ name: string; qty: number }>;
  others: { shop: number; buyer: number };
}

// ── The team ─────────────────────────────────────────────────

export type ThingTab = "waiting" | "live" | "declined";
export interface AdminThings {
  things: Array<
    ThingCard & { thingId: number; seller: string; idStatus: string | null; sentAt: string; warnings: number }
  >;
  counts: { waiting: number; ids: number };
  next: number | null;
  settings: { free: number; feeSantim: number };
}
export interface AdminThing extends ThingFull {
  thingId: number;
  sellerId: number;
  status: ThingStatus;
  note: string | null;
  extra: boolean;
  paid: boolean;
  sentAt: string;
  seen: string;
  before: boolean;
  idStatus: string | null;
  others: { live: number; declined: number };
  reports: number;
  warnings: {
    lowPrice: { usualSantim: number } | null;
    usedPhoto: Array<{ id: number; name: string; status: ThingStatus; seller: string; photo: string | null }>;
    newAccount: boolean;
  };
  canDecide: boolean;
}
export interface AdminId {
  userId: number;
  name: string;
  phone: string | null;
  joinedAt: string;
  kind: IdKind;
  status: "waiting" | "approved" | "ask" | "declined";
  note: string | null;
  hasPhoto: boolean;
  sentAt: string;
  decidedAt: string | null;
  /** Other accounts that sent an ID with the same number. */
  sameNumber: number;
}

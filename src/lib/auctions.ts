/** Auctions, buy together and bans (2 Jan 2027): what the server answers, and small sums for the pages. */
import type { MarketShop, PayMethod, PayTo } from "./api";
import { ta } from "./i18n-auctions";

export type AuctionStatus = "paying" | "open" | "checking" | "won" | "sold" | "lapsed" | "unsold" | "stopped";
export interface AuctionCard {
  number: number;
  id: string;
  name: string;
  photoUrl: string | null;
  status: AuctionStatus;
  firstSantim: number;
  priceSantim: number | null;
  bids: number;
  startsAt: string;
  endsAt: string;
  shop: MarketShop;
}
export interface AuctionPage {
  auctions: AuctionCard[];
  more: boolean;
  kinds: string[];
  now: string;
}
export interface BidRow {
  id: number;
  /** Null = you. Everyone else's name is hidden by the server. */
  name: string | null;
  amountSantim: number;
  at: string;
}
export interface AuctionFull {
  id: string;
  /** Opens this auction in Telegram, for the Share button. */
  link: string;
  status: AuctionStatus;
  item: {
    publicId: string;
    name: string;
    description: string | null;
    facts: Record<string, string>;
    photos: Array<string | null>;
  };
  shop: MarketShop & { open: boolean };
  /** Cars, rentals and houses: the winner is called, no order is made. */
  asks: boolean;
  firstSantim: number;
  stepSantim: number;
  priceSantim: number | null;
  nextSantim: number;
  buyNowSantim: number | null;
  reserveMet: boolean;
  bids: number;
  lastBids: BidRow[];
  startsAt: string;
  endsAt: string;
  now: string;
  soldSantim: number | null;
  stopReason: string | null;
  own: boolean;
  mine: {
    topSantim: number | null;
    maxSantim: number | null;
    leading: boolean;
    won: boolean;
    winUntil: string | null;
    orderId: string | null;
  };
  /** What their deposit lets them bid here. Null = this auction asks for no deposit. */
  deposit: { pct: number; upToSantim: number; hasSantim: number; waitingSantim: number } | null;
}
export type MyAuction = Omit<AuctionCard, "number"> & {
  topSantim: number | null;
  leading: boolean;
  won: boolean;
  soldSantim: number | null;
  winUntil: string | null;
};
export interface ShopAuctionFull extends AuctionCard {
  productId: string;
  variantId: number;
  stepSantim: number;
  reserveSantim: number | null;
  buyNowSantim: number | null;
  costSantim: number | null;
  opened: number;
  people: number;
  bidList: Array<{ id: number; name: string; times: number; amountSantim: number; at: string }>;
  winner: { name: string; santim: number; times: number } | null;
  winUntil: string | null;
  orderNumber: number | null;
  next: { name: string; santim: number } | null;
  checking: boolean;
  /** Cars, rentals and houses: until then the shop says if the winner bought it. */
  sayUntil: string | null;
  stopReason: string | null;
  now: string;
}
export interface AuctionRules {
  maxDays: number;
  finishHours: number;
  /** 0 = no deposit. */
  depositPct: number;
  /** 0 = free for every shop. */
  hostFeeSantim: number;
  freeVerified: boolean;
}
export interface ShopAuctions {
  auctions: AuctionCard[];
  /** Versions that already have an auction that isn't finished. */
  busy: number[];
  on: boolean;
  rules: AuctionRules;
  /** What this shop pays to host one auction now. */
  feeSantim: number;
  verified: boolean;
  payTo: PayTo;
  methods: PayMethod[];
  now: string;
}
export interface AdminAuctions {
  auctions: Array<
    AuctionCard & {
      flags: Array<{
        id: number;
        kind: string;
        data: unknown;
        userId: number | null;
        name: string | null;
      }>;
    }
  >;
  check: number;
  running: number;
  rules: AuctionRules;
  canDecide: boolean;
  canChange: boolean;
}

/** The three amounts to tap, as in the picture: the next bid, one step more, three steps more. */
export function bidChoices(a: Pick<AuctionFull, "nextSantim" | "stepSantim" | "buyNowSantim">): number[] {
  return [0, 1, 3]
    .map((n) => a.nextSantim + n * a.stepSantim)
    .filter((v, i) => i === 0 || a.buyNowSantim === null || v < a.buyNowSantim);
}

// ── The deposit to bid ───────────────────────────────────────

export interface MyDeposit {
  pct: number;
  balanceSantim: number;
  inUseSantim: number;
  freeSantim: number;
  upToSantim: number;
  holds: Array<{
    /** lead: the highest bid, or their limit. won: until they bought it. mark: the team decides. */
    why: "lead" | "won" | "mark";
    santim: number;
    ofSantim: number;
    auctionId: string | null;
    name: string | null;
    photoUrl: string | null;
  }>;
  moves: Array<{ id: number; kind: "paid" | "back" | "kept" | "lost"; santim: number; at: string }>;
  waiting: Array<{ id: number; santim: number; at: string }>;
  goingBackSantim: number;
  payTo: PayTo;
  methods: PayMethod[];
}
export interface DepositReturn {
  id: number;
  userId: number;
  name: string;
  phone: string | null;
  santim: number;
  status: "waiting" | "sent" | "failed";
  reference: string | null;
  note: string | null;
  at: string;
  decidedAt: string | null;
  paid: Array<{ id: number; amountSantim: number; method: PayMethod; reference: string; at: string }>;
}
/** The same sums as the server's deposit-wallet.ts: up to a whole birr, and down to one. */
export const depositFor = (santim: number, pct: number) => Math.ceil((santim * pct) / 10_000) * 100;
export const coveredBy = (santim: number, pct: number) =>
  pct > 0 ? Math.floor(Math.max(0, santim) / pct) * 100 : 0;
/** The least anyone can send at once. */
export const LEAST_DEPOSIT = 10_00;
/** What is still to pay before someone can bid this much. */
export const depositToPay = (santim: number, pct: number, has: number) => {
  const miss = depositFor(santim, pct) - has;
  return miss <= 0 ? 0 : Math.max(miss, LEAST_DEPOSIT);
};

// ── Buy together ─────────────────────────────────────────────

export interface OpenGroup {
  id: string;
  name: string;
  left: number;
  offSantim: number;
  endsAt: string;
  mine: boolean;
}
export interface Together {
  offer: { offSantim: number; people: number; hours: number } | null;
  groups: OpenGroup[];
  now: string;
}
export interface ItemExtras {
  together: Together | null;
  auction: { id: string; priceSantim: number | null; firstSantim: number; endsAt: string } | null;
}
export interface GroupFull {
  id: string;
  /** Opens this group in Telegram, for "Invite friends". */
  link: string;
  status: "open" | "full" | "failed" | "stopped";
  canJoin: boolean;
  people: number;
  /** In the order they joined; null = you. */
  names: Array<string | null>;
  endsAt: string;
  offSantim: number;
  item: { publicId: string; name: string; photoUrl: string | null };
  versions: Array<{ id: number; options: string[]; normalSantim: number; unitSantim: number }>;
  shop: MarketShop;
  mine: {
    status: "in" | "ordering" | "ordered" | "failed" | "out";
    variantId: number;
    unitSantim: number;
    normalSantim: number;
    fulfilment: "delivery" | "pickup";
    zoneName: string | null;
    orderId: string | null;
  } | null;
  now: string;
}
export interface MyGroup {
  id: string;
  name: string;
  photoUrl: string | null;
  status: "in" | "ordering";
  unitSantim: number;
  left: number;
  endsAt: string;
}
export interface GroupOffer {
  productId: string;
  name: string;
  photoUrl: string | null;
  lowestSantim: number;
  offSantim: number;
  people: number;
  hours: number;
  near: boolean;
  active: boolean;
}
export interface ShopGroups {
  allowed: boolean;
  on: boolean;
  offers: GroupOffer[];
  groups: Array<{ id: string; name: string; joined: number; people: number; endsAt: string }>;
  month: { full: number; sold: number; newBuyers: number };
  now: string;
}

// ── Bans ─────────────────────────────────────────────────────

export const BAN_AREAS = ["auction", "group", "earn", "sell"] as const;
export type BanArea = (typeof BAN_AREAS)[number];
export type BanReason = "no_buy" | "cheating" | "other";
export interface BanRules {
  noBuyTimes: number;
  noBuyDays: number;
  cheatDays: number;
}
export interface MyBan {
  id: number;
  areas: BanArea[];
  reason: BanReason;
  note: string | null;
  until: string | null;
}
export interface Ban extends MyBan {
  userId: number | null;
  shopId: number | null;
  name: string | null;
  phone: string | null;
  at: string;
  by: string | null;
  over: boolean;
  liftedAt: string | null;
  liftedBy: string | null;
  liftNote: string | null;
}
export interface BanFlag {
  id: number;
  area: BanArea;
  kind: string;
  about: string;
  userId: number | null;
  name: string | null;
  shopId: number | null;
  shop: string | null;
  shopCode: string | null;
  data: unknown;
  at: string;
}
export interface Mark {
  id: number;
  userId: number;
  name: string | null;
  shopId: number;
  shop: string;
  about: string;
  why: string;
  at: string;
  /** It counts already; only the deposit waits for a person. */
  counted: boolean;
  depositSantim: number;
}
export const areaNames = (areas: BanArea[]) => areas.map((a) => ta().area[a] ?? a).join(", ");
/** "no_shop" → its words; an unknown warning still says something readable. */
/** Nobody bids on a used thing, so a new account is only that there. */
export const flagName = (kind: string, area?: string) =>
  (area === "sell" && ta().flag[`${kind}_sell`]) || (ta().flag[kind] ?? kind.replace(/_/g, " "));

/** One colour for a person's circle, always the same for the same name. */
const COLOURS = ["#ff9500", "#5856d6", "#34c759", "#af52de", "#2a78c0", "#ff2d55", "#30b0c7"];
export const personColour = (name: string) =>
  COLOURS[[...name].reduce((n, c) => (n * 31 + c.codePointAt(0)!) % 997, 7) % COLOURS.length]!;

/** Selling tools a plan can include, in the server's order (its `PAID_TOOLS`). */
export const PAID_TOOLS = ["group", "deals", "earn", "wholesale"] as const;

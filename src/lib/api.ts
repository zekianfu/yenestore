import type { PriceUnit, ShopKind } from "./kinds";
import { language, t } from "./i18n";
import type { ShownPart } from "./shop-page";

/**
 * Calls to yenestore-api. The session token from POST /v1/session is kept in memory only and
 * replaced when the API sends a renewed one (X-Session-Token).
 */
const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "";
let token: string | null = null;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: Record<string, unknown>;
  constructor(status: number, code: string, message: string, fields?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

/**
 * A signal that ends a request after `ms`. AbortSignal.timeout is missing on older phones
 * (iOS 15, Android WebView before 103), where calling it would make every request fail.
 */
export function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === "function") return AbortSignal.timeout(ms);
  const c = new AbortController();
  setTimeout(() => c.abort(new DOMException("The request took too long.", "TimeoutError")), ms);
  return c.signal;
}

let onEnded: (() => void) | null = null;
/** Called once when the server says the session is over (an hour without use, or 12 hours in all). */
export function onSessionEnded(cb: () => void) {
  onEnded = cb;
}

function networkError(err: unknown): ApiError {
  return err instanceof DOMException && err.name === "TimeoutError"
    ? new ApiError(0, "network", t().errSlow)
    : new ApiError(0, "network", t().errOffline);
}

/** A private picture (an applicant's paper) for staff: fetched with the session, never cached. */
export async function apiBlob(path: string): Promise<Blob> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/v1${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: "no-store",
      signal: timeoutSignal(20_000),
    });
  } catch (err) {
    throw networkError(err);
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: { code: string; message: string } };
    throw new ApiError(res.status, data.error?.code ?? "internal", data.error?.message ?? t().errPhotoLoad);
  }
  return res.blob();
}

/** A file made by the server (Excel), saved to the computer's downloads. */
export async function apiFile(path: string, fallbackName: string): Promise<void> {
  const blob = await apiBlob(path);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fallbackName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<T> {
  const method = init.method ?? (init.body ? "POST" : "GET");
  let res: Response;
  let signedIn: boolean;
  for (let attempt = 0; ; attempt++) {
    signedIn = token !== null;
    try {
      res = await send(path, method, init);
    } catch (err) {
      // Only reading is tried again: an order, payment or any change is never sent twice.
      if (method === "GET" && attempt < RETRY_DELAYS.length && !isTimeout(err)) {
        await wait(RETRY_DELAYS[attempt] ?? 0);
        continue;
      }
      throw networkError(err);
    }
    // A proxy's error page (not our JSON) means the server wasn't reached. The API's own 503s
    // ("switched off", "shop not ready") are answers, shown at once and never tried again.
    const fromProxy = !(res.headers.get("content-type") ?? "").includes("application/json");
    if (
      method === "GET" &&
      attempt < RETRY_DELAYS.length &&
      fromProxy &&
      [502, 503, 504].includes(res.status)
    ) {
      await wait(RETRY_DELAYS[attempt] ?? 0);
      continue;
    }
    break;
  }
  return read<T>(res, signedIn);
}

/** Waits before trying a failed page load again: a dropped connection often comes back at once. */
const RETRY_DELAYS = [700, 2000];
// A little randomness, so many phones that lost the server together don't all come back at once.
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms * (0.75 + Math.random() * 0.5)));
const isTimeout = (err: unknown) => err instanceof DOMException && err.name === "TimeoutError";

function send(path: string, method: string, init: { body?: unknown; timeoutMs?: number }) {
  return fetch(`${BASE}/v1${path}`, {
    method,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      // Error messages come back in this language (English where there's no translation yet).
      "Accept-Language": language(),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    // A request that hangs on a weak connection ends with a clear message instead of a spinner.
    signal: timeoutSignal(init.timeoutMs ?? 15_000),
  });
}

async function read<T>(res: Response, signedIn: boolean): Promise<T> {
  const renewed = res.headers.get("X-Session-Token");
  if (renewed) setToken(renewed);
  let data: { error?: { code: string; message: string; fields?: Record<string, unknown> } };
  try {
    data = (await res.json()) as typeof data;
  } catch (err) {
    // A good answer that couldn't be read (the connection dropped, or the time ran out while it
    // arrived) is not a success: the caller would act on empty data.
    if (res.ok) throw networkError(err);
    data = {};
  }
  if (!res.ok) {
    const e = data.error;
    // A session that ran out can't be renewed from here: Telegram's signed data is as old as it is.
    // One asked before signing in can be refused just after it: that says nothing about the session.
    if (res.status === 401 && signedIn && token) onEnded?.();
    throw new ApiError(res.status, e?.code ?? "internal", e?.message ?? t().errSomething, e?.fields);
  }
  return data as T;
}

/**
 * Tells the server about a crash or a failed page, without the session or any personal data:
 * the server cleans the text again. At most 10 reports per opening, each different text once.
 */
const reported = new Set<string>();
export function reportClientError(kind: "crash" | "error" | "rejection", err: unknown, page?: string) {
  const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  if (reported.size >= 10 || reported.has(message)) return;
  reported.add(message);
  const stack = err instanceof Error ? err.stack?.slice(0, 4000) : undefined;
  void fetch(`${BASE}/v1/client-errors`, {
    method: "POST",
    // Plain text needs no extra CORS round trip when the API is on another address; the server
    // reads the JSON inside either way.
    headers: { "Content-Type": "text/plain" },
    body: JSON.stringify({
      kind,
      message: message.slice(0, 1000),
      stack,
      page: page && /^[A-Za-z]{1,40}$/.test(page) ? page : undefined,
    }),
  }).catch(() => {});
}

export function setToken(t: string) {
  token = t;
  onToken?.(t);
}
let onToken: ((t: string) => void) | null = null;
/** The computer version keeps its session while the tab is open (lib/computer.ts). */
export function keepToken(cb: (t: string) => void) {
  onToken = cb;
}
/** Forgets the session (signed out on this computer). */
export function dropToken() {
  token = null;
}
export function hasSession(): boolean {
  return token !== null;
}

// ── Shapes returned by the API ───────────────────────────────

export type Language = "am" | "en" | "om";
export type Entry =
  | { kind: "home" }
  | { kind: "shop"; code: string }
  | { kind: "product"; code: string; productId: string }
  | { kind: "deals" }
  | { kind: "earnings" }
  | { kind: "order"; code: string; orderId: string }
  | {
      kind: "manage";
      code?: string;
      orderNumber?: number;
      page?:
        | "team"
        | "billing"
        | "verify"
        | "ads"
        | "requests"
        | "money"
        | "day"
        | "messages"
        | "page"
        | "channels"
        | "auctions"
        | "groups"
        | "deals"
        | "earn"
        | "problems"
        | "posts";
      auctionId?: number;
    }
  | { kind: "auctions" }
  | { kind: "auction"; id: string; post?: number }
  | { kind: "group"; id: string }
  | { kind: "apply" }
  | {
      kind: "admin";
      requestId?: number;
      paymentId?: number;
      adId?: number;
      dealId?: number;
      thingId?: number;
      problemId?: number;
      returnId?: number;
    }
  | { kind: "deposit" }
  | { kind: "thing"; thingId: string }
  | { kind: "sell" }
  | { kind: "question"; questionId: number }
  | { kind: "staffJoin"; token: string }
  | { kind: "computer"; code: string }
  | { kind: "search"; q: string }
  | { kind: "join"; token: string }
  | { kind: "alerts"; alertId?: number }
  | { kind: "unknown" };

export interface Me {
  id: number;
  firstName: string;
  language: Language | null;
  phone: string | null;
  canMessage: boolean;
  /** The delivery address remembered at checkout, or null. */
  savedAddress: string | null;
  /** "Personalised for me" (For you) in Settings. */
  personalised: boolean;
  shops: Array<{
    code: string;
    name: string;
    /** The shop's kind (kinds.png): cars, rentals and houses take requests, not orders. */
    type?: string;
    status: string;
    role: string;
    accentColor: string;
    logoUrl: string | null;
  }>;
  isAdmin: boolean;
  /** Yene Store's own link, for "Share Yene Store". */
  homeLink: string;
  /** Yene Store staff role, or null. The server checks it again on every page and action. */
  platformRole: "super_admin" | "reviewer" | "support" | null;
}

export interface Application {
  id: number;
  status: "draft" | "submitted" | "needs_info" | "approved" | "declined";
  shopName: string | null;
  shopType: string | null;
  city: string | null;
  area: string | null;
  proof: "licence" | "id" | null;
  hasProof: boolean;
  tin: string | null;
  lat: number | null;
  lng: number | null;
  hasShopPhoto: boolean;
  submittedAt: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  reapplyAfter: string | null;
}
export interface SignupRules {
  proof: boolean;
  tin: boolean;
  pin: boolean;
  shopPhoto: boolean;
  review: boolean;
  terms: boolean;
  approval: boolean;
  reapplyWait: boolean;
}
export interface ApplyState {
  application: Application | null;
  missing: string[];
  phoneOk: boolean;
  rules?: SignupRules;
  approvedCode?: string | null;
  /** The opening fee, while paying is on (paywall). */
  fee?: ApplicationFee | null;
  cities?: string[];
  reapplyDays?: number;
}

export type RequestTab = "new" | "asked" | "approved" | "declined";
export interface RequestList {
  requests: Array<{
    id: number;
    shopName: string;
    shopType: string | null;
    city: string | null;
    area: string | null;
    noLicence: boolean;
    at: string | null;
  }>;
  counts: { new: number; asked: number; approvedMonth: number; declinedMonth: number; shopsOpen: number };
}
export interface ShopRequest {
  id: number;
  status: "submitted" | "needs_info" | "approved" | "declined";
  shopName: string;
  shopType: string | null;
  city: string | null;
  area: string | null;
  proof: "licence" | "id" | null;
  hasProof: boolean;
  hasShopPhoto: boolean;
  tin: string | null;
  lat: number | null;
  lng: number | null;
  submittedAt: string | null;
  decidedAt: string | null;
  decidedBy: string | null;
  decisionNote: string | null;
  applicant: { firstName: string; lastName: string | null; username: string | null; phone: string | null };
  checks: { phoneShared: boolean; phoneUsedBy: string[]; tinUsedBy: string[]; missing: string[] };
  suggestedCode: string | null;
  shop: { code: string; status: string } | null;
  fee: {
    amountSantim: number;
    method: PayMethod | null;
    reference: string | null;
    hasReceipt: boolean;
    payment: { id: number; status: PaymentStatus; reference: string } | null;
  } | null;
}

export type TeamRole = "manager" | "staff";
export interface Team {
  members: Array<{
    userId: number;
    name: string;
    username: string | null;
    role: "owner" | TeamRole;
    joinedAt: string;
  }>;
  invites: Array<{ id: number; role: TeamRole; expiresAt: string }>;
  maxMembers: number;
}
export interface InviteLink {
  id: number;
  role: TeamRole;
  expiresAt: string;
  link: string;
}
export interface InvitePreview {
  state: "ok" | "used" | "expired" | "closed" | "member";
  role: TeamRole;
  shop: { code: string; name: string; accentColor: string; logoUrl: string | null };
}

/** Buyers can open only open or paused shops; a shop still being set up has no buyer page yet. */
export const buyersCanSee = (status: string) => status === "open" || status === "paused";

export interface Shop {
  /** The shop's Telegram link, for the Share button. */
  link?: string;
  code: string;
  name: string;
  type: string;
  status: "open" | "paused" | "setup" | "closed";
  pausedUntil: string | null;
  accentColor: string;
  logoUrl: string | null;
  welcomeText: string | null;
  city: string | null;
  area: string | null;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  pickupAddress: string | null;
  pickupHours: string | null;
  freeDeliveryAboveSantim: number | null;
  deliveryTimeText: string | null;
  maxQtyPerItem: number;
  phone: string | null;
  hoursText: string | null;
  policyText: string | null;
  /** Stars from delivered orders; average is null until the first review. */
  rating?: Rating;
  /** Verified by Yene Store (the blue seal). */
  verified?: boolean;
  /** Whether this shop's pages may lead to the marketplace and other shops. */
  otherShops?: boolean;
  /** What the shop sells: its product fields and how buyers act. */
  kind?: ShopKind;
}
export interface ShopPage {
  shop: Shop;
  categories: Array<{ id: number; name: string; icon: string | null }>;
  zones: Array<{ id: number; name: string; feeSantim: number }>;
  /** The area of this buyer's last delivery here, when the shop still offers it. */
  myZoneId?: number | null;
  /** The owner's own front page; null when the shop never published one. */
  front?: ShownPart[] | null;
  /** The shop has discount codes working now, so checkout shows a place to type one. */
  hasCodes?: boolean;
}
export interface ProductCard {
  publicId: string;
  name: string;
  categoryId: number | null;
  priceFrom: number;
  priceTo: number;
  photo: string | null;
  inStock: boolean;
  /** "256 GB · New": the cheapest version's first choice and the condition, if any. */
  meta: string | null;
  /** The cheapest version's price before its discount (santim), or null. */
  wasFrom: number | null;
  /** The biggest discount among the versions, in whole percent, or null. */
  salePct: number | null;
  /** What the price is for: one item, or a day / month (rentals). */
  priceUnit?: PriceUnit;
  /** The price is a Deals day's, until then. */
  dealEndsAt?: string | null;
  /** Sold from this many pieces only; the price is the one for that many. */
  atLeast?: number | null;
}
export interface Product {
  /** "Share and earn": the part of the price someone who shares it gets, or null. */
  earnPercent?: number | null;
  /** The price is a Deals day's until then; `now` is the server's time to count from. */
  dealEndsAt?: string | null;
  now?: string;
  /** Wholesale steps (lib/deals.ts). */
  wholesale?: {
    steps: Array<{ qty: number; offSantim: number }>;
    together: boolean;
    only: boolean;
    maxQty: number;
  } | null;
  /** The item's Telegram link, for the Share button. */
  link?: string;
  publicId: string;
  name: string;
  description: string | null;
  facts: Record<string, string>;
  optionNames: string[];
  priceUnit?: PriceUnit;
  photos: string[];
  variants: Array<{
    id: number;
    options: string[];
    priceSantim: number;
    /** The price before the discount, when the shop shows one. */
    wasPriceSantim: number | null;
    /** The price outside a Deals day. */
    normalSantim?: number;
    left: number | null;
    inStock: boolean;
  }>;
}
export interface CartLine {
  variantId: number;
  priceSantim: number;
  options: string[];
  productName: string;
  productPublicId: string;
  orderable: boolean;
  inStock: boolean;
  left: number | null;
}
export type OrderStatus =
  "new" | "confirmed" | "out_for_delivery" | "ready_for_pickup" | "delivered" | "cancelled";
export interface OrderItem {
  variantId?: number;
  productName: string;
  options: string[];
  unitPriceSantim: number;
  qty: number;
  lineTotalSantim: number;
  /** The product's first photo as it is today; null when it has none. */
  photo: string | null;
}
/** What a row in a list of orders shows: the first item with its photo, and how many more. */
export interface OrderRowItems {
  firstItem: string | null;
  firstPhoto: string | null;
  moreItems: number;
  itemCount: number;
}
export interface BuyerOrder {
  publicId: string;
  number: number;
  status: OrderStatus;
  fulfilment: "delivery" | "pickup";
  zoneName: string | null;
  address: string | null;
  note: string | null;
  subtotalSantim: number;
  discountSantim: number;
  discountCode: string | null;
  deliveryFeeSantim: number;
  totalSantim: number;
  canCancel: boolean;
  /** The buyer said "I got my order" (R8), and whether they may say it now. */
  received?: boolean;
  canSayReceived?: boolean;
  createdAt: string;
  items: OrderItem[];
  events?: Array<{ status: OrderStatus; at: string }>;
  /** The buyer's own review of this order, if any, and whether they may write one now. */
  review?: { rating: number; body: string | null; reply: string | null; photos?: string[] } | null;
  canReview?: boolean;
}
export interface StaffOrderRow extends OrderRowItems {
  id: number;
  number: number;
  status: OrderStatus;
  fulfilment: "delivery" | "pickup";
  buyerName: string;
  phone: string;
  zoneName: string | null;
  totalSantim: number;
  createdAt: string;
  /** Picks the picture for an item without a photo. */
  shopType: string;
}
export interface StaffOrder extends Omit<StaffOrderRow, keyof OrderRowItems> {
  next: OrderStatus | null;
  canCancel: boolean;
  address: string | null;
  lat: number | null;
  lng: number | null;
  note: string | null;
  subtotalSantim: number;
  discountSantim: number;
  discountCode: string | null;
  deliveryFeeSantim: number;
  stockHeldUntil: string | null;
  cancelReason: string | null;
  buyerSaidReceivedAt: string | null;
  /** The shop's own block on this order's buyer; missing on answers that don't carry it. */
  buyerBlockId?: number | null;
  items: OrderItem[];
  events: Array<{ status: OrderStatus; at: string }>;
}
/** A buyer blocked at one shop: automatically after 3 refused orders, or by the shop. */
export interface ShopBlock {
  id: number;
  reason: "refusals" | "shop";
  name: string | null;
  phone: string | null;
  createdAt: string;
  orders: number;
  refused: number;
}
export interface Summary {
  newCount: number;
  ordersToday: number;
  openCount: number;
  deliveredToday: number;
  cashToday: number;
}

// ── Owner tools: catalogue (step 2) ──────────────────────────

export type ProductStatus = "draft" | "active" | "hidden";
export interface CatalogueSetup {
  type: string;
  /** The shop's kind: how buyers act and what a price is for. */
  kind?: ShopKind;
  fields: Array<{ key: string; label: string; labelAm: string; choices?: string[] }>;
  /** Option names the shop type offers; empty: the shop names its own (up to 2). */
  options: string[];
  suggestions: Record<string, string[]>;
  categories: Array<{ id: number; name: string }>;
  maxPhotos: number;
}
export interface ManageProductRow {
  publicId: string;
  name: string;
  status: ProductStatus;
  hiddenByYeneStore: boolean;
  categoryId: number | null;
  updatedAt: string;
  priceFrom: number | null;
  priceTo: number | null;
  variantCount: number;
  available: number;
  lowCount: number;
  soldOutCount: number;
  photo: string | null;
  salePct: number | null;
}
export interface ManageVariant {
  id: number;
  options: string[];
  priceSantim: number;
  /** What one costs the shop; absent for people who may not see it. */
  costSantim?: number | null;
  wasPriceSantim: number | null;
  onHand: number;
  held: number;
}
export interface ManageProduct {
  publicId: string;
  /** Sent back on save; the server refuses it if someone else saved in between. */
  version: string;
  name: string;
  categoryId: number | null;
  description: string | null;
  facts: Record<string, string>;
  optionNames: string[];
  priceUnit?: PriceUnit;
  status: ProductStatus;
  /** Yene Store hid it after a report: the shop can't show it until staff allow it. */
  hiddenByYeneStore: boolean;
  hiddenReason: string | null;
  photos: Array<{ key: string; url: string | null }>;
  variants: ManageVariant[];
}
export interface LowItem {
  publicId: string;
  productName: string;
  options: string[];
  left: number;
}
export interface Look {
  name: string;
  type: string;
  accentColor: string;
  logo: { key: string; url: string | null } | null;
  welcomeText: string | null;
  version: string;
  typeLocked: boolean;
  readyColours: string[];
  minContrast: number;
}

export interface DeliveryZone {
  id: number;
  name: string;
  feeSantim: number;
  active: boolean;
}

export interface DeliverySettings {
  version: string;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  pickupAddress: string | null;
  pickupHours: string | null;
  freeDeliveryAboveSantim: number | null;
  deliveryTimeText: string | null;
  zones: DeliveryZone[];
  addisAreas: string[];
  maxZones: number;
}

export interface Upload {
  url: string;
  fields: Record<string, string>;
  key: string;
  publicUrl: string;
}

export interface Setup {
  code: string;
  status: "setup" | "open" | "paused" | "closed";
  link: string;
  required: { link: boolean; look: boolean; product: boolean; delivery: boolean; contact: boolean };
  done: number;
  total: number;
  canOpen: boolean;
  optional: { logo: boolean; policies: boolean; team: boolean };
}
export interface CodeCheck {
  code: string;
  available: boolean;
  problem: string | null;
}
/** The owner's own pause, and whether this shop is theirs to pause or open. */
export interface PauseState {
  status: "setup" | "open" | "paused" | "closed";
  by: "owner" | "platform" | "billing" | null;
  until: string | null;
  canPause: boolean;
  canResume: boolean;
}
export interface Contact {
  phone: string | null;
  hoursText: string | null;
  /** The owner's own checked number, offered until a shop phone is chosen. */
  suggestedPhone?: string | null;
}
export interface ShareKit {
  link: string;
  post: string;
  /** PNG picture as a data: address. */
  qr: string;
}

export interface Dashboard {
  today: { orders: number; salesSantim: number; newPeople: number };
  month: { orders: number; salesSantim: number; newPeople: number };
  ordersWaiting: number;
  shops: { setup: number; open: number; paused: number; closed: number };
  requests: { new: number; asked: number };
  /** Reports from buyers still open. */
  openReports: number;
  /** Verified badge requests waiting for staff. */
  badgeRequests: number;
  /** Deals day items waiting for staff. */
  dealItems?: number;
  /** Things and IDs to check, and order problems the buyers asked Yene Store to look at. */
  things: number;
  problems: number;
  /** Payments to check and deposits to send back. */
  payments?: number;
  /** Warnings, and wins that weren't bought, that wait for a person. */
  toDecide?: number;
  /** Bot messages and timed jobs that gave up in the last 7 days. */
  stuck: number;
}

export interface StuckWork {
  days: number;
  messageCount: number;
  jobCount: number;
  messages: Array<{
    id: number;
    method: string;
    kind: string;
    about: string;
    order: { number: number; shop: string } | null;
    attempts: number;
    error: string;
    createdAt: string;
  }>;
  jobs: Array<{
    id: number;
    kind: string;
    order: { number: number; shop: string } | null;
    attempts: number;
    error: string;
    createdAt: string;
  }>;
}

export type ReportReason = "fake" | "misleading" | "scam" | "offensive" | "other";
export interface BuyerReport {
  id: number;
  status: "open" | "closed";
  reason: ReportReason;
  note: string | null;
  outcome: string | null;
  createdAt: string;
  closedAt: string | null;
  reporter: string;
  openOnSame: number;
  /** Null for something a person sells, and for a conversation. */
  shop: { id: number; name: string; code: string; status: string } | null;
  thing: { id: number; name: string; status: string | null } | null;
  talk: boolean;
  /** On the report's own page: what was written, when it is about a conversation. */
  thread?: {
    id: number;
    name: string;
    messages: Array<{ id: number; side: "buyer" | "seller"; name: string; body: string; at: string }>;
  } | null;
  product: {
    id: number;
    name: string;
    publicId: string;
    status: string | null;
    hiddenByStaff: boolean;
    hiddenReason: string | null;
    deletedByShop: boolean;
  } | null;
}
export type ShopFilter = "all" | "open" | "setup" | "paused" | "closed";
export interface AdminShopRow {
  id: number;
  code: string;
  name: string;
  type: string;
  city: string | null;
  area: string | null;
  status: Shop["status"];
  statusBy: "owner" | "platform" | "billing" | null;
  accentColor: string;
  logoUrl: string | null;
  createdAt: string;
  ordersMonth: number;
}
export interface AdminShop {
  id: number;
  code: string;
  name: string;
  type: string;
  status: Shop["status"];
  statusBy: "owner" | "platform" | "billing" | null;
  statusNote: string | null;
  accentColor: string;
  logoUrl: string | null;
  city: string | null;
  area: string | null;
  phone: string | null;
  /** null once deleted. */
  link: string | null;
  createdAt: string;
  openedAt: string | null;
  /** Deleted by Yene Store: kept for its orders and payments only. */
  deletedAt: string | null;
  requestId: number | null;
  owner: { name: string; username: string | null; phone: string | null } | null;
  teamSize: number;
  products: { total: number; active: number };
  orders: {
    all: number;
    waiting: number;
    inProgress: number;
    deliveredMonth: number;
    salesMonth: number;
    cancelledMonth: number;
  };
  recentOrders: Array<{
    id: number;
    number: number;
    status: OrderStatus;
    totalSantim: number;
    createdAt: string;
  }>;
  history: Array<{ action: string; createdAt: string; actor: string | null }>;
  canChange: boolean;
  canDelete: boolean;
  billing: AdminShopBilling;
  verifiedAt: string | null;
  verifyWarnedAt: string | null;
  canRemoveBadge: boolean;
}

// ── Super admin: all orders, buyers, blocks (step 3d-2) ──────

export type OrderFilter = "all" | "new" | "active" | "delivered" | "cancelled";
export interface AdminOrderRow {
  id: number;
  number: number;
  status: OrderStatus;
  fulfilment: "delivery" | "pickup";
  buyerId: number;
  buyerName: string;
  phone: string;
  totalSantim: number;
  createdAt: string;
  shopId: number;
  shopName: string;
  shopType: string;
  itemCount: number;
  firstItem: string | null;
  firstPhoto: string | null;
  moreItems: number;
}
export interface AdminOrders {
  orders: AdminOrderRow[];
  nextBefore: number | null;
}
export interface AdminOrder extends Omit<StaffOrder, "next" | "canCancel" | "shopType"> {
  shop: { id: number; name: string; code: string; status: string; type: string };
  buyerId: number;
  blockedEverywhere: boolean;
}
export interface AdminBuyerRow {
  id: number;
  firstName: string;
  lastName: string | null;
  username: string | null;
  phone: string | null;
  orders: number;
  shops: number;
  lastOrderAt: string | null;
  /** When the person first opened Yene Store (the dashboard's "New people"). */
  joinedAt: string;
  blocked: boolean;
}
export interface AdminBuyer {
  id: number;
  firstName: string;
  lastName: string | null;
  username: string | null;
  phone: string | null;
  phoneVerified: boolean;
  otherPhones: string[];
  joinedAt: string;
  numbers: {
    all: number;
    delivered: number;
    cancelled: number;
    refused: number;
    disputed: number;
    spentSantim: number;
    shops: number;
  };
  recentOrders: Array<{
    id: number;
    number: number;
    status: OrderStatus;
    totalSantim: number;
    createdAt: string;
    shopName: string;
  }>;
  blocks: Array<{
    id: number;
    everywhere: boolean;
    shopName: string | null;
    phone: string | null;
    account: boolean;
    reason: string;
    createdAt: string;
  }>;
  /** Can't order anywhere now (the same rule as placing an order). */
  blockedEverywhere: boolean;
  /** Blocked with "Block on all shops", so "Remove the block" applies. */
  blockedByUs: boolean;
  /** A number from an older order is on the blocked list. */
  oldNumberBlocked: boolean;
  canChange: boolean;
}
export interface AdminBlocks {
  blocks: Array<{
    id: number;
    phone: string | null;
    userId: number | null;
    firstName: string | null;
    lastName: string | null;
    createdAt: string;
  }>;
  canChange: boolean;
}

/** Super admin reports (step 3d-3). */
export interface ReportPeriod {
  day: string;
  placed: number;
  delivered: number;
  cancelled: number;
  salesSantim: number;
}
export interface Report {
  range: { from: string; to: string; days: number };
  unit: "day" | "month";
  summary: {
    placed: number;
    delivered: number;
    cancelled: number;
    salesSantim: number;
    deliveryFeesSantim: number;
    averageSantim: number;
    itemsSold: number;
    buyers: number;
    newBuyers: number;
    shopsWithOrders: number;
    shopsOpened: number;
    requests: { received: number; approved: number; declined: number };
  };
  periods: ReportPeriod[];
  shops: {
    rows: {
      id: number;
      name: string;
      code: string;
      city: string | null;
      placed: number;
      delivered: number;
      cancelled: number;
      salesSantim: number;
    }[];
    count: number;
  };
  cities: { city: string | null; shops: number; placed: number; delivered: number; salesSantim: number }[];
  bestSellers: { shopId: number; shopName: string; product: string; qty: number; salesSantim: number }[];
  cancellations: { reason: string; orders: number; valueSantim: number }[];
}

/** Yene Store's own staff and the record (step 3d-4). */
export type PlatformRole = "super_admin" | "reviewer" | "support";
export interface StaffList {
  people: {
    userId: number;
    name: string;
    username: string | null;
    role: PlatformRole;
    since: string;
    isYou: boolean;
  }[];
  invites: { id: number; role: PlatformRole; createdAt: string; expiresAt: string; by: string }[];
}
export interface StaffInviteLink {
  id: number;
  role: PlatformRole;
  expiresAt: string;
  link: string;
}
export interface StaffInvitePreview {
  state: "ok" | "used" | "expired" | "member";
  role: PlatformRole;
  currentRole: PlatformRole | null;
}
export interface RecordRow {
  id: number;
  action: string;
  createdAt: string;
  actor: { id: number; name: string | null } | null;
  shop: { id: number; name: string | null } | null;
  targetName: string | null;
  role: string | null;
  note: string | null;
}
export interface SwitchRow {
  key: string;
  on: boolean;
  note: string | null;
  changedAt: string | null;
  changedBy: string | null;
}

/** Which whole features are switched off right now (GET /switches). */
export async function offFeatures(): Promise<Set<string>> {
  try {
    return new Set((await api<{ off: string[] }>("/switches")).off);
  } catch {
    // If this can't be read, the server still refuses anything switched off.
    return new Set();
  }
}

export interface RecordPage {
  rows: RecordRow[];
  nextBefore: number | null;
}

// ── Paywall (PAYWALL_PLAN.md) ────────────────────────────────

export type PayMethod = "telebirr" | "bank";
export interface PayTo {
  telebirrNumber: string | null;
  telebirrName: string | null;
  bankName: string | null;
  bankAccount: string | null;
  bankAccountName: string | null;
}
export interface ApplicationFee {
  dueSantim: number;
  methods: PayMethod[];
  payTo: PayTo;
  method: PayMethod | null;
  reference: string | null;
  hasReceipt: boolean;
}
export interface BillingSettings {
  enabled: boolean;
  enabledAt: string | null;
  openingFeeSantim: number;
  freeMonths: number;
  graceDays: number;
  payTo: PayTo;
  /** How many followers a shop on free months reaches; null = all. */
  freeFollowerReach: number | null;
  /** Posting in the shops' own channels and groups is free for every shop. */
  channelsFree: boolean;
  /** Paid tools free for every shop, whatever its plan. */
  freeTools: string[];
  /** "What people search for" is free for every shop. */
  searchWordsFree: boolean;
}
export interface Plan {
  id: number;
  name: string;
  monthlySantim: number;
  yearlySantim: number;
  maxProducts: number | null;
  maxTeam: number | null;
  /** How many followers the shop's messages and posts reach; null = all. */
  followerReach: number | null;
  hideOtherShops: boolean;
  /** Discount codes, holiday looks and the computer version. */
  ownerTools: boolean;
  /** Posting in the shop's own channels and groups. */
  channelPosts: boolean;
  /** Paid selling tools: auctions, buy together, deals, … */
  tools: string[];
  /** "What people search for". */
  searchWords: boolean;
  active: boolean;
  sort: number;
}
export interface BillingPage {
  settings: BillingSettings;
  plans: Plan[];
}
export type Coverage =
  | { state: "off" | "free_forever" | "not_open" }
  | {
      state: "active" | "grace" | "ended";
      endsAt: string;
      graceEndsAt: string;
      by: "trial" | "paid" | "free";
    };
export type PaymentStatus = "waiting" | "confirmed" | "rejected" | "to_refund" | "refunded";
export type PaymentTab = "waiting" | "refund" | "done";
export interface PaymentList {
  payments: Array<{
    id: number;
    kind: "opening" | "plan" | "ad" | "deal" | "thing" | "deposit" | "hosting";
    status: PaymentStatus;
    amountSantim: number;
    method: PayMethod;
    months: number | null;
    planName: string | null;
    shopId: number | null;
    shopName: string | null;
    applicationId: number | null;
    adId: number | null;
    /** A top place on a Deals day: the item it is for. */
    itemName?: string | null;
    thingId: number | null;
    thingName: string | null;
    /** Who sent it, for a deposit to bid. */
    personName?: string | null;
    createdAt: string;
  }>;
  /** Deposits people asked back, in the refund tab. */
  returns?: Array<{ id: number; userId: number; name: string; santim: number; at: string }>;
  counts: { waiting: number; refund: number };
}
export interface PaymentDetail {
  id: number;
  kind: "opening" | "plan" | "ad" | "deal" | "thing" | "deposit" | "hosting";
  status: PaymentStatus;
  shopId: number | null;
  applicationId: number | null;
  adId: number | null;
  itemName?: string | null;
  thingId: number | null;
  thingName: string | null;
  personName?: string | null;
  planId: number | null;
  months: number | null;
  amountSantim: number;
  method: PayMethod;
  reference: string;
  hasReceipt: boolean;
  submittedBy: number;
  decidedBy: number | null;
  decidedAt: string | null;
  note: string | null;
  coveredFrom: string | null;
  coveredUntil: string | null;
  createdAt: string;
  planName: string | null;
  shopName: string | null;
  shopCode: string | null;
  /** A hosting fee that waits: what it costs now. */
  feeNowSantim?: number | null;
}
export interface ShopBillingPage {
  enabled: boolean;
  coverage: Coverage;
  plan: Plan | null;
  freeForever: boolean;
  canPay: boolean;
  plans?: Array<Plan & { prices: Array<{ months: number; amountSantim: number }> }>;
  methods?: PayMethod[];
  payTo?: PayTo;
  payments?: Array<{
    id: number;
    status: PaymentStatus;
    amountSantim: number;
    months: number | null;
    method: PayMethod;
    reference: string;
    note: string | null;
    planName: string | null;
    coveredUntil: string | null;
    createdAt: string;
  }>;
}
export interface AdminShopBilling {
  enabled: boolean;
  coverage: Coverage;
  plan: { id: number; name: string } | null;
  freeForever: boolean;
  freeUntil: string | null;
  paidUntil: string | null;
}

// ── Marketplace and reviews (design-renders-2026-12-25/marketplace.png) ──

export interface Rating {
  count: number;
  average: number | null;
}
/** A shop as the marketplace shows it: circle, name, place and stars. */
export interface MarketShop {
  code: string;
  name: string;
  type: string;
  city: string | null;
  area: string | null;
  accentColor: string;
  logoUrl: string | null;
  rating: Rating;
  verified: boolean;
}
export interface MarketItem extends Omit<ProductCard, "categoryId"> {
  shop: MarketShop;
  /** A paid place (ads.png): the ad's id, shown with an "Ad" label. Null or absent = not paid. */
  ad?: number | null;
}

// ── For you (design-renders-2026-12-25/foryou.png) ──────────
export type ForYouReason =
  | { kind: "viewed"; term: string; times: number }
  | { kind: "searched"; words: string }
  | { kind: "follow"; shop: string }
  | { kind: "ordered"; shop: string }
  | { kind: "shop"; shop: string }
  | { kind: "popular" };
export interface ForYouItem extends MarketItem {
  why: ForYouReason;
}
export interface ForYouList {
  items: ForYouItem[];
  /** searched: the term came only from searches, never from items opened. */
  because: { term: string | null; searched: boolean; follow: string | null } | null;
  /** False when the person turned it off, or staff switched For you off: popular items. */
  personalised: boolean;
  /** Yene Store staff switched For you off for everyone (not the person's own setting). */
  paused: boolean;
}

// ── Ads (design-renders-2026-12-25/ads.png) ──────────────────

export type AdPlace = "banner" | "search" | "listing";
export type AdState = "waiting" | "scheduled" | "running" | "ended" | "rejected" | "stopped";
/** A home banner (A1): the picture, who it's from, and where a tap goes. */
export interface AdBanner {
  adId: number;
  pictureUrl: string | null;
  by: string;
  shopCode: string | null;
  productId: string | null;
  linkUrl: string | null;
}
/** One length a place sells (adtimes.png T3): minutes, its price in santim, and whether shops can buy it. */
export interface AdLength {
  minutes: number;
  priceSantim: number;
  on: boolean;
}
/** What a shop can buy: only the lengths that are on. */
export type AdOffer = Omit<AdLength, "on">;
/** The super admin's ad settings (T3–T5). */
export interface AdSettings {
  banner: { slots: number; lengths: AdLength[] };
  search: { lengths: AdLength[] };
  listing: { every: number; lengths: AdLength[] };
  bannerEverySeconds: number;
  bannerHoldSeconds: number;
  aheadDays: number;
}
/** A change Yene Store made to a running or booked ad's time (T6), newest first. */
export interface AdTimeChange {
  at: string;
  kind: "add" | "remove" | "end" | "now";
  minutes?: number;
  before: string;
  after: string;
  note: string;
  /** Staff only: who made it, as a short name. */
  by?: string;
}
export interface ShopAd {
  id: number;
  place: AdPlace;
  product: { publicId: string; name: string | null } | null;
  words: string[] | null;
  pictureUrl: string | null;
  pictureKey: string | null;
  minutes: number;
  /** The start the owner chose, if any (it starts at approval if that is later). */
  wantStartAt: string | null;
  priceSantim: number;
  state: AdState;
  paymentStatus: PaymentStatus | null;
  note: string | null;
  startsAt: string | null;
  endsAt: string | null;
  seen: number;
  tapped: number;
  ordered: number;
  createdAt: string;
  changes: AdTimeChange[];
}
/** The owner's Promote and My ads (A3, A4). */
export interface ShopAdsPage {
  on: boolean;
  /** Ads only show, and can be bought, while the marketplace switch is on too. */
  marketplace: boolean;
  /** Only a shop open to buyers can run an ad. */
  shopOpen: boolean;
  /** Per place, the lengths shops can buy now; empty = not offered. */
  lengths: Record<AdPlace, AdOffer[]>;
  /** How many days ahead a start may be chosen. */
  aheadDays: number;
  methods: PayMethod[];
  payTo: PayTo;
  /** When a banner place frees up, if all are taken now. */
  bannerFreeFrom: string | null;
  ads: ShopAd[];
}
export interface AdminAdRow {
  id: number;
  place: AdPlace;
  status: string;
  state: AdState;
  startsAt: string | null;
  endsAt: string | null;
  minutes: number;
  priceSantim: number;
  sponsor: string | null;
  shopName: string | null;
  shopCode: string | null;
  accentColor: string | null;
  logoUrl: string | null;
  method: PayMethod | null;
  createdAt: string;
}
/** The staff Ads page (A5). */
export interface AdminAdList {
  ads: AdminAdRow[];
  counts: { check: number; running: number };
  settings: AdSettings;
  on: boolean;
  marketplace: boolean;
  methods: Array<"telebirr" | "bank">;
}
/** One ad for staff (A6). */
export interface AdDetail {
  id: number;
  place: AdPlace;
  shopId: number | null;
  sponsor: string | null;
  linkUrl: string | null;
  words: string[] | null;
  minutes: number;
  wantStartAt: string | null;
  priceSantim: number;
  status: string;
  state: AdState;
  startsAt: string | null;
  endsAt: string | null;
  note: string | null;
  seen: number;
  tapped: number;
  ordered: number;
  createdAt: string;
  pictureUrl: string | null;
  changes: AdTimeChange[];
  shop: { name: string; code: string; status: string; accentColor: string } | null;
  product: { publicId: string; name: string | null } | null;
  payment: {
    id: number;
    status: PaymentStatus;
    method: PayMethod;
    amountSantim: number;
    reference: string;
    hasReceipt: boolean;
  } | null;
}
/** One of the buyer's item alerts (alerts.png, I3). Prices are whole ETB. */
export interface ItemAlert {
  id: number;
  label: string;
  maxPrice: number | null;
  shopType: string | null;
  area: string | null;
  expiresAt: string;
  ended: boolean;
  newCount: number;
}
/** One alert with what matches it now (I4). */
export interface AlertDetail {
  alert: Omit<ItemAlert, "newCount">;
  items: Array<
    MarketItem & {
      reason: "new" | "restock" | "cheaper" | null;
      matchedAt: string | null;
      wasPrice: number | null;
      /** The price this alert matched at (the lowest among versions in stock), in santim. */
      matchPrice: number | null;
      isNew: boolean;
    }
  >;
}
export interface MarketOrder {
  publicId: string;
  number: number;
  status: OrderStatus;
  totalSantim: number;
  createdAt: string;
  shop: MarketShop;
  firstItem: string | null;
  firstPhoto: string | null;
  moreItems: number;
  itemCount: number;
  /** What the buyer told about this order, if anything. */
  problem: "open" | "team" | "closed" | null;
  canTell: boolean;
  canReview: boolean;
  canOrderAgain: boolean;
  /** The first item's id while a question about it can be asked. */
  askAbout: string | null;
}
export interface Review {
  id: number;
  rating: number;
  body: string | null;
  photos?: string[];
  name: string;
  createdAt: string;
  reply: string | null;
  repliedAt: string | null;
  orderNumber?: number | null;
  hiddenAt?: string | null;
  hiddenReason?: string | null;
  /** Hints of a fake review (R8), for platform staff only. */
  flags?: string[];
}
export interface ReviewPage extends Rating {
  /** How many reviews gave 5, 4, 3, 2 and 1 stars. */
  spread: number[];
  reviews: Review[];
  nextAfter: number | null;
}

// ── Follow shops (follow.png) ──────────────────────────────────
export interface FollowPrefs {
  newItems: boolean;
  discounts: boolean;
  reopen: boolean;
  posts: boolean;
}
export interface FollowState {
  followers: number;
  /** False for the shop's own team, who never see the button. */
  canFollow: boolean;
  following: boolean;
  prefs: FollowPrefs | null;
  mutedUntil: string | null;
  /** A discount code the shop gives its followers, while this one can still use it. */
  gift?: { code: string; percent: number | null; amountSantim: number | null; minSantim: number } | null;
}
export interface FollowingShop {
  code: string;
  name: string;
  logo: string | null;
  paused: boolean;
  /** Closed for good: shown so the buyer can still unfollow it. */
  closed: boolean;
  pausedUntil: string | null;
  mutedUntil: string | null;
  newItems: number;
  discounts: number;
  post: string | null;
}
export interface OwnerFollowers {
  followers: number;
  /** What the plan reaches; null = every follower. */
  reach: number | null;
  /** How many a post would reach right now. */
  reaches: number;
  postedToday: { text: string; reached: number; at: string } | null;
  on: boolean;
}

// ── The shop's own channels and groups (1 Jan 2027) ──────────

export interface Channel {
  id: number;
  kind: "channel" | "group";
  title: string;
  members: number | null;
  language: "en" | "am";
  canPost: boolean;
  canPin: boolean;
  canInvite: boolean;
  newItems: boolean;
  discounts: boolean;
  reopen: boolean;
  soldOut: boolean;
  askFirst: boolean;
  /** Its new posts become items (views/PostViews.tsx). */
  readPosts: boolean;
  readAskFirst: boolean;
  readPieces: number;
  welcome: boolean;
  maxPerDay: number;
  fromHour: number;
  toHour: number;
  /** A "Follow us" post was sent there. */
  followPost: boolean;
}
export interface ChannelsPage {
  on: boolean;
  allowed: boolean;
  gifts: boolean;
  /** The gift a "Follow us" post gives now; a new one with another percent replaces it. */
  gift: { code: string; percent: number } | null;
  /** The shop is open (or paused), so it can post. */
  open: boolean;
  canChange: boolean;
  max: number;
  channels: Channel[];
}
export interface ChannelPost {
  id: number;
  kind: "items" | "discounts" | "reopen" | "own" | "follow";
  status: "waiting" | "queued" | "held" | "sent" | "failed";
  /** Failed without an answer from Telegram: it may be in the channel all the same. */
  unsure?: boolean;
  text: string | null;
  name: string | null;
  count: number;
  soldOut: boolean;
  pinned: boolean;
  photo: string | null;
  channel: string;
  at: string;
  opened: number;
  follows: number;
  orders: number;
}
export interface ChannelPosts {
  month: { opened: number; follows: number; orders: number };
  more: boolean;
  posts: ChannelPost[];
}

// ── Verified badge (decided 26 Dec) ──────────────────────────

export type VerifyRuleKey =
  "days" | "delivered" | "buyers" | "rating" | "cancels" | "disputes" | "pause" | "licence";
export interface VerifyRule {
  key: VerifyRuleKey;
  met: boolean;
  value: number | null;
  target: number | null;
  count?: number;
  needCount?: number;
  proof?: "licence" | "id" | null;
}
export interface VerifyProgress {
  rules: VerifyRule[];
  done: number;
  allMet: boolean;
}
export interface OwnerVerify {
  on: boolean;
  isOwner: boolean;
  shopStatus: Shop["status"];
  verifiedAt: string | null;
  warnedAt: string | null;
  keepBy: string | null;
  pending: { at: string } | null;
  declined: { note: string | null; at: string; againAt: string } | null;
  progress: VerifyProgress;
  canApply: boolean;
}
export interface VerifyRequestRow {
  id: number;
  status: "pending" | "approved" | "declined";
  createdAt: string;
  decidedAt: string | null;
  shopId: number;
  code: string;
  name: string;
  accentColor: string;
  logoUrl: string | null;
}
export interface VerifyRequest {
  id: number;
  status: "pending" | "approved" | "declined";
  createdAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
  owner: string | null;
  shop: {
    id: number;
    code: string;
    name: string;
    accentColor: string;
    logoUrl: string | null;
    status: Shop["status"];
    verifiedAt: string | null;
  };
  now: VerifyProgress;
  reports90: number;
  licenceRequestId: number | null;
}
export interface VerifyRules {
  days: number;
  delivered: number;
  buyers: number;
  ratingTenths: number;
  reviews: number;
  cancelPct: number;
  disputes: number;
}

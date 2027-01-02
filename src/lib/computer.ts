/**
 * The computer version (yenestore.net/manage): the same app in a browser, with a side menu and
 * three pages of its own. The session lives in this tab only: closing it signs the computer out of
 * sight, and the server ends it after 12 hours anyway.
 */
import type { Route } from "../App";
import { dropToken, keepToken, setToken, type Me } from "./api";
import { isInTelegram } from "./telegram";

const TOKEN = "yene.pc";
const SHOP = "yene.pc.shop";
const box = {
  get: (k: string) => {
    try {
      return sessionStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      sessionStorage.setItem(k, v);
    } catch {
      // Private windows may refuse: the session then lasts until the page is loaded again.
    }
  },
  drop: (k: string) => {
    try {
      sessionStorage.removeItem(k);
    } catch {
      // nothing was kept
    }
  },
};

/** Opened in a browser at /manage, not by Telegram. */
export const onComputer = () => !isInTelegram() && /^\/manage(\/|$)/.test(window.location.pathname);

/** From now on the session, and every renewal of it, is kept in this tab. */
export function startComputer(): boolean {
  keepToken((t) => box.set(TOKEN, t));
  const t = box.get(TOKEN);
  if (t) setToken(t);
  return t !== null;
}
export function forgetComputer() {
  box.drop(TOKEN);
  dropToken();
}

type Shop = Me["shops"][number];
type PageKey =
  "home" | "orders" | "products" | "money" | "credit" | "customers" | "page" | "codes" | "settings";
/** The side menu, top to bottom, with each page's address. */
const PAGES = {
  home: "manageHome",
  orders: "manage",
  products: "manageProducts",
  money: "manageMoney",
  credit: "manageCredit",
  customers: "manageCustomers",
  page: "managePage",
  codes: "manageCodes",
  settings: "manageShop",
} as const satisfies Record<PageKey, Route["name"]>;

const EDITORS_ONLY = new Set<PageKey>(["money", "customers", "page", "codes"]);
export const pagesFor = (role: Shop["role"]) =>
  (Object.keys(PAGES) as PageKey[]).filter((k) => role !== "staff" || !EDITORS_ONLY.has(k));
export const pageRoute = (key: PageKey, code: string) => ({ name: PAGES[key], code }) as Route;

/** Which menu page a route belongs to: itself, or the one it was opened from. */
export function pageOf(stack: Route[]): PageKey | null {
  for (let i = stack.length - 1; i >= 0; i--) {
    const name = stack[i]!.name;
    const key = (Object.keys(PAGES) as PageKey[]).find((k) => PAGES[k] === name);
    if (key) return key;
  }
  return null;
}

/** The page an address asks for: /manage/money. */
export function routeAt(path: string, shop: Shop): Route {
  const key = path.split("/")[2] as PageKey | undefined;
  const ok = key && pagesFor(shop.role).includes(key);
  if (ok) return pageRoute(key, shop.code);
  return shop.status === "setup" ? { name: "manageSetup", code: shop.code } : pageRoute("home", shop.code);
}

/** The shop they worked on last in this tab, or their first. */
export const shopAtStart = (me: Me): Shop | undefined =>
  me.shops.find((s) => s.code === box.get(SHOP)) ?? me.shops[0];
export const rememberShop = (code: string) => box.set(SHOP, code);

/** Parts of the shop that stay on the phone: people, the plan, ads and the badge. */
export const PHONE_ONLY = new Set<Route["name"]>([
  "manageTeam",
  "manageMember",
  "manageInvite",
  "manageBilling",
  "managePay",
  "manageAds",
  "managePromote",
  "manageVerify",
  "manageDealTop",
  "manageEarnPay",
]);

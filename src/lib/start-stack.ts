import type { Route } from "../App";
import type { Entry, Me } from "./api";
import { writeLook } from "./find";
import { t } from "./i18n";

/** Where the link the app was opened with should land (plan section 3.2). */
export function routeFor(entry: Entry, me: Me): Route {
  switch (entry.kind) {
    case "shop":
      return { name: "shop", code: entry.code };
    case "product":
      return { name: "product", code: entry.code, id: entry.productId };
    case "deals":
      return { name: "marketDeals" };
    case "earnings":
      return { name: "myEarnings" };
    case "order":
      return { name: "order", code: entry.code, id: entry.orderId };
    case "manage": {
      // A code that isn't one of theirs (for example the link from the approval message after the
      // owner picked a new link) falls back to their shops; the server checks access anyway.
      const shop = me.shops.find((s) => s.code === entry.code);
      if (shop && entry.orderNumber)
        return { name: "manageOrder", code: shop.code, number: entry.orderNumber };
      // The team page is the owner's; anyone else lands on the shop's first page.
      if (shop && entry.page === "team" && shop.role === "owner")
        return { name: "manageTeam", code: shop.code };
      if (shop && entry.page === "billing") return { name: "manageBilling", code: shop.code };
      if (shop && entry.page === "verify" && shop.role !== "staff")
        return { name: "manageVerify", code: shop.code };
      if (shop && entry.page === "ads" && shop.role !== "staff")
        return { name: "manageAds", code: shop.code };
      if (shop && entry.page === "day") return { name: "manageDay", code: shop.code };
      if (shop && entry.page === "money" && shop.role !== "staff")
        return { name: "manageMoney", code: shop.code };
      if (shop && entry.page === "page" && shop.role !== "staff")
        return { name: "managePage", code: shop.code };
      if (shop && entry.page === "channels" && shop.role !== "staff")
        return { name: "manageChannels", code: shop.code };
      if (shop && entry.auctionId) return { name: "manageAuction", code: shop.code, id: entry.auctionId };
      if (shop && entry.page === "auctions") return { name: "manageAuctions", code: shop.code };
      if (shop && entry.page === "posts" && shop.role !== "staff")
        return { name: "manageFromPosts", code: shop.code };
      if (shop && entry.page === "groups") return { name: "manageGroups", code: shop.code };
      if (shop && entry.page === "deals" && shop.role !== "staff")
        return { name: "manageDeals", code: shop.code };
      if (shop && entry.page === "earn" && shop.role !== "staff")
        return { name: "manageEarn", code: shop.code };
      if (shop && entry.page === "problems") return { name: "manageProblems", code: shop.code };
      if (shop && entry.page === "messages" && shop.role === "owner")
        return { name: "manageMessages", code: shop.code };
      // "See all" under new requests: that list, not Home.
      if (shop && entry.page === "requests") return { name: "manage", code: shop.code };
      if (shop) return manageHome(shop);
      return me.shops.length === 1 ? manageHome(me.shops[0]!) : { name: "managePick" };
    }
    case "home":
      // The bot's menu button: owners land on their Home page, everyone else on the Yene Store
      // marketplace (the old welcome page shows there while the marketplace is switched off).
      return me.shops.length === 1
        ? manageHome(me.shops[0]!)
        : me.shops.length
          ? { name: "managePick" }
          : { name: "market" };
    case "join":
      return { name: "join", token: entry.token };
    case "computer":
      return { name: "computerApprove", code: entry.code };
    case "staffJoin":
      return { name: "staffJoin", token: entry.token };
    case "apply":
      return { name: "apply" };
    case "alerts":
      return entry.alertId ? { name: "alert", id: entry.alertId } : { name: "alerts" };
    case "auctions":
      return { name: "auctions" };
    case "auction":
      return { name: "auction", id: entry.id };
    case "group":
      return { name: "group", id: entry.id };
    case "deposit":
      return { name: "myDeposit" };
    case "search":
      return { name: "marketSearch", look: writeLook({ q: entry.q }) };
    case "thing":
      return { name: "marketThing", id: entry.thingId };
    case "sell":
      return { name: "marketSell" };
    case "question":
      return { name: "marketQuestion", id: entry.questionId };
    case "admin":
      // The server checks the role on every request; this only picks the first page.
      if (!me.isAdmin) return { name: "message", title: t().notAvailable };
      if (entry.paymentId) return { name: "adminPayment", id: entry.paymentId };
      if (entry.returnId) return { name: "adminReturn", id: entry.returnId };
      if (entry.dealId) return { name: "adminDeal", id: entry.dealId };
      if (entry.adId) return { name: "adminAd", id: entry.adId };
      if (entry.thingId) return { name: "adminThing", id: entry.thingId };
      if (entry.problemId) return { name: "adminProblem", id: entry.problemId };
      return entry.requestId ? { name: "adminRequest", id: entry.requestId } : { name: "adminHome" };
    default:
      return { name: "message", title: t().shopNotFound };
  }
}

/**
 * The pages the app starts with. A link that opens deep (the bot's "Open order", a shared
 * product) gets its hub underneath, so Back and the tabs lead somewhere.
 */
export function stackFor(entry: Entry, me: Me): Route[] {
  const top = routeFor(entry, me);
  const shop = "code" in top ? me.shops.find((s) => s.code === top.code) : undefined;
  switch (top.name) {
    case "product":
    case "order":
      return [{ name: "shop", code: top.code }, top];
    case "manageOrder":
    case "manageTeam":
    case "manageBilling":
    case "manageVerify":
    case "manageAds":
    case "manageDay":
    case "manageMoney":
    case "manageMessages":
    case "manageChannels":
    case "managePage":
    case "manageFromPosts":
    case "manageAuctions":
    case "manageGroups":
    case "manageDeals":
    case "manageEarn":
    case "manageProblems":
      return shop ? [manageHome(shop), top] : [top];
    case "adminRequest":
    case "adminPayment":
    case "adminReturn":
    case "adminAd":
    case "adminDeal":
    case "adminThing":
    case "adminProblem":
      return [{ name: "adminHome" }, top];
    case "manageAuction":
      return shop ? [manageHome(shop), { name: "manageAuctions", code: shop.code }, top] : [top];
    case "auction":
      return [{ name: "market" }, { name: "auctions" }, top];
    case "auctions":
    case "myDeposit":
    case "group":
    case "alerts":
    case "marketSearch":
    case "marketDeals":
    case "myEarnings":
    case "marketThing":
    case "marketSell":
      return [{ name: "market" }, top];
    case "marketQuestion":
      return [{ name: "market" }, { name: "marketQuestions" }, top];
    case "alert":
      return [{ name: "market" }, { name: "alerts" }, top];
    default:
      return [top];
  }
}

/** A shop being set up opens on its checklist; an open shop on Home. */
export function manageHome(shop: Me["shops"][number]): Route {
  return shop.status === "setup"
    ? { name: "manageSetup", code: shop.code }
    : { name: "manageHome", code: shop.code };
}

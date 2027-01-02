import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { kindFor, loadKinds, useKinds } from "./lib/kinds";
import { hideSplash } from "./lib/splash";
import { MyRequestsView, RequestFormView, ShopRequestsView } from "./views/RequestViews";
import {
  api,
  ApiError,
  hasSession,
  offFeatures,
  onSessionEnded,
  setToken,
  type AdPlace,
  type Entry,
  type Language,
  type Me,
  type PaymentTab,
  type OrderFilter,
  type ShopFilter,
  type Setup,
  type ShopPage,
} from "./lib/api";
import {
  addToCart,
  cartCount,
  cartFull,
  loadCart,
  loadCarts,
  saveCart,
  setQty,
  type CartItem,
} from "./lib/cart";
import { CartCount } from "./lib/basket";
import {
  MarketCartView,
  MarketCheckoutView,
  MarketOrdersView,
  OrderedView,
  SavedView,
  type Placed,
} from "./views/BuyViews";
import { accentFor, textAccent, tint } from "./lib/colour";
import { useTheme } from "./lib/theme";
import { LANGUAGES, setLanguage, t } from "./lib/i18n";
import { stackFor } from "./lib/start-stack";
import {
  forgetComputer,
  onComputer,
  pageOf,
  PHONE_ONLY,
  rememberShop,
  routeAt,
  shopAtStart,
  startComputer,
} from "./lib/computer";
import { td } from "./lib/i18n-desk";
import { ComputerApproveView, ComputersView, ComputerSignIn, DeskFrame } from "./views/ComputerViews";
import { DeskMoneyView } from "./views/DeskMoneyView";
import { DeskProductsView } from "./views/SheetViews";
import {
  closeApp,
  isInTelegram,
  rawInitData,
  showBackButton,
  startTelegram,
  storageGet,
  storageSet,
} from "./lib/telegram";
import { AdminDecideView, AdminPaperView, AdminRequestView, AdminRequestsView } from "./views/AdminViews";
import { AdminHomeView, AdminShopsView, AdminShopView } from "./views/AdminShopViews";
import { AdminShopDeleteView, AdminShopProductsView } from "./views/AdminDeleteViews";
import {
  AdminBlocksView,
  AdminBuyersView,
  AdminBuyerView,
  AdminOrdersView,
  AdminOrderView,
} from "./views/AdminOrderViews";
import { AdminReportsView } from "./views/AdminReportViews";
import { AdminBuyerReportView, AdminBuyerReportsView } from "./views/AdminBuyerReportViews";
import { AdminStuckView } from "./views/AdminStuckView";
import { HelpView, ReportView } from "./views/HelpViews";
import {
  AdminRecordView,
  AdminSwitchesView,
  AdminMessagesView,
  AdminSettingsView,
  AdminSettingView,
  AdminStaffInviteView,
  AdminStaffMemberView,
  AdminStaffView,
  StaffJoinView,
} from "./views/AdminStaffViews";
import { AdminKindView, AdminKindsView } from "./views/AdminKindViews";
import { ForYouView } from "./views/ForYouViews";
import { ApplyView, HomeView } from "./views/ApplyView";
import {
  AdminDealEditView,
  AdminDealsView,
  AdminDealView,
  DealAddView,
  DealDaysView,
  DealDayView,
  DealTopView,
  MarketDealsView,
} from "./views/DealsViews";
import { AdminReturnView, DepositPayView, MyDepositView } from "./views/DepositViews";
import { AdminEarnView, EarnPayView, MyEarningsView, ShareEarnView } from "./views/EarnViews";
import { WholesaleListView, WholesaleView } from "./views/WholesaleViews";
import { tds } from "./lib/i18n-deals";
import { CartView } from "./views/CartView";
import { LanguageView } from "./views/LanguageView";
import { ManageOrderView, ManageOrdersView, ManagePickView } from "./views/ManageViews";
import { DeliveryView } from "./views/DeliveryView";
import { LookView, ManageShopView } from "./views/LookView";
import { InviteView, JoinView, MemberView, TeamView } from "./views/TeamView";
import { ProductEditView, ProductsView } from "./views/ProductAdmin";
import { OrderView, OrdersView } from "./views/OrderViews";
import { BlocksView } from "./views/BlocksView";
import { PauseView } from "./views/PauseView";
import { ProductView } from "./views/ProductView";
import { ContactView, PoliciesView, SetupLinkView, SetupView, ShareKitView } from "./views/SetupViews";
import { ShopAboutView, ShopSearchView, ShopView } from "./views/ShopView";
import { AdminSameView, AdminSearchesView, EasyToFindView, OwnerSearchesView } from "./views/FindTeamViews";
import { CategoriesView, FiltersView, MarketFindView, type FindRoute } from "./views/FindViews";
import { lastLook, type AlertFind } from "./lib/find";
import { AdminSearchView, ManageSearchView } from "./views/SearchViews";
import {
  AdminTabBar,
  Center,
  ManageTabBar,
  PageTitle,
  TabBar,
  TopBar,
  type AdminTab,
  type BuyerTab,
  type ManageTab,
} from "./views/common";
import type { LookKey, PartKind } from "./lib/shop-page";
import { CustomersView, CustomerView } from "./views/CustomerViews";
import { CodeAddView, CodesView } from "./views/DiscountViews";
import {
  DeskPageView,
  PageLookView,
  PageSeeView,
  PartView,
  ShopListView,
  ShopPageView,
} from "./views/ShopPageViews";
import { AlertEditView, AlertView, AlertsView } from "./views/AlertViews";
import { FollowingView, PostView } from "./views/FollowViews";
import {
  AdminVerifyListView,
  AdminVerifyRulesView,
  AdminVerifyView,
  OwnerVerifyView,
} from "./views/VerifyViews";
import {
  AdminAdPlaceView,
  AdminAdsView,
  AdminAdView,
  AdminHouseBannerView,
  ManageAdsView,
  PromoteView,
  type PromoteStart,
} from "./views/AdViews";
import { AppearanceView, MenuView, SettingsView, type MenuArea } from "./views/MenuView";
import {
  AdminBillingView,
  AdminPaymentsView,
  AdminPaymentView,
  AdminPlanView,
  ManageBillingView,
  ManagePayView,
} from "./views/BillingViews";
import { cancelRestoreScroll, restoreScroll } from "./lib/scroll";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { OfflineBar } from "./components/OfflineBar";
import {
  AdminShopReviewsView,
  ManageReviewsView,
  MarketHomeView,
  MarketShopsView,
  MarketTabBar,
  RateView,
  ReviewsView,
} from "./views/MarketViews";
import {
  EntriesView,
  EntryView,
  ManageHomeView,
  MoneySettingsView,
  MoneyView,
  type EntryKind,
} from "./views/MoneyViews";
import { ChannelPostsView, ChannelView, ChannelsView, FollowPostView } from "./views/ChannelViews";
import { AuctionFinishView, AuctionsView, AuctionView, MyBidsView } from "./views/AuctionViews";
import {
  NewAuctionView,
  ShopAuctionsView,
  ShopAuctionView,
  type AuctionStart,
} from "./views/ShopAuctionViews";
import { GroupJoinView, GroupOfferView, GroupView, ShopGroupsView } from "./views/GroupViews";
import { AdminAuctionsView, AdminBanChangeView, AdminBansView, AdminBanView } from "./views/BanViews";
import type { Ban, BanArea } from "./lib/auctions";
import type { Tab } from "./lib/posts";
import { ShopCategoriesView } from "./views/CategoryViews";
import { PhotoSearchView } from "./views/PhotoFindViews";
import { FromPostsView, FromPostView } from "./views/PostViews";
import { CreditAddView, CreditPersonView, CreditView } from "./views/CreditViews";
import { DayView, SellView, StockItemView, StockView, type StockShow } from "./views/SellViews";
import { AdminIdsView, AdminIdView, AdminThingsView, AdminThingView } from "./views/AdminThingViews";
import { ItemReviewsView } from "./views/ItemReviewViews";
import { AdminProblemsView, AdminProblemView, ProblemView, ShopProblemsView } from "./views/ProblemViews";
import { AskView, MyQuestionsView, QuestionView, ShopQuestionsView } from "./views/QuestionViews";
import {
  MyThingView,
  SellIdView,
  SellOneView,
  ThingFormView,
  ThingsView,
  ThingView,
} from "./views/ThingViews";
import { ts } from "./lib/i18n-sell";
import type { QuestionAbout } from "./lib/sell";
import { tm } from "./lib/i18n-money";
import { allowLeave, leaveBlocked, setLeaveAsker } from "./lib/leave-guard";

export type Route =
  | { name: "home" }
  | { name: "shop"; code: string }
  /** `look` is the search as text (lib/find.ts); `all` looks in every shop from inside this one. */
  | { name: "search"; code: string; look?: string; all?: true }
  | { name: "findFilters"; of: FindRoute; look: string; code?: string }
  | { name: "product"; code: string; id: string; from?: "market"; found?: string }
  | { name: "cart"; code: string }
  | { name: "orders"; code: string }
  /** "Ask the seller" shops (kinds.png): the request form, and the buyer's requests there. */
  | { name: "request"; code: string; id: string }
  | { name: "requests"; code: string }
  | { name: "order"; code: string; id: string; fresh?: boolean }
  | { name: "managePick" }
  | { name: "manage"; code: string }
  /** The owner's money pages (1 Jan 2027). */
  | { name: "manageHome"; code: string }
  | { name: "manageMoney"; code: string }
  | { name: "manageEntry"; code: string; kind: EntryKind }
  | { name: "manageEntries"; code: string }
  | { name: "manageReceipt"; code: string; id: number }
  | { name: "manageMessages"; code: string }
  | { name: "manageCredit"; code: string }
  | { name: "manageCreditPerson"; code: string; id: number; pay?: boolean }
  | { name: "manageCreditAdd"; code: string }
  | { name: "manageSell"; code: string; credit?: boolean }
  | { name: "manageDay"; code: string }
  | { name: "manageStock"; code: string; show: StockShow }
  | { name: "manageStockItem"; code: string; id?: number }
  /** The shop's own front page, customers and discount codes (2 Jan 2027). */
  | { name: "managePage"; code: string }
  | { name: "managePart"; code: string; id?: string; add?: PartKind }
  | { name: "managePageLook"; code: string; look: LookKey }
  | { name: "managePageSee"; code: string }
  | { name: "manageCustomers"; code: string }
  | { name: "manageCustomer"; code: string; id: string }
  | { name: "manageCodes"; code: string }
  | { name: "manageCodeAdd"; code: string }
  /** The shop's own Telegram channels and groups (1 Jan 2027). */
  | { name: "manageChannels"; code: string }
  | { name: "manageChannel"; code: string; id: number }
  | { name: "manageChannelFollow"; code: string; id: number }
  | { name: "manageChannelPosts"; code: string; id?: number }
  | { name: "manageCategories"; code: string }
  /** Items read from the shop's posts (2 Jan 2027). */
  | { name: "manageFromPosts"; code: string }
  | { name: "manageFromPost"; code: string; id: number; tab: Tab }
  /** Auctions, buy together and bans (2 Jan 2027). */
  | { name: "auctions" }
  | { name: "auction"; id: string }
  | { name: "auctionFinish"; id: string }
  | { name: "myBids" }
  /** The deposit to bid, paying it, and sending it back (the team). */
  | { name: "myDeposit" }
  | { name: "depositPay"; santim: number; upToSantim: number; auctionId: string | null }
  | { name: "adminReturn"; id: number }
  | { name: "group"; id: string }
  | { name: "groupJoin"; code: string; id: string; group?: string; variantId?: number }
  | { name: "manageAuctions"; code: string }
  | { name: "manageAuctionNew"; code: string; again?: AuctionStart; productId?: string }
  | { name: "manageAuction"; code: string; id: number; note?: string }
  | { name: "manageGroups"; code: string }
  | { name: "manageGroup"; code: string; id?: string }
  | { name: "adminAuctions" }
  | { name: "adminBans"; user?: number; shop?: number; title?: string }
  | {
      name: "adminBan";
      user?: number;
      shop?: number;
      flag?: number;
      area?: BanArea;
      person?: string;
      shopName?: string;
      days: number;
    }
  | { name: "adminBanChange"; ban: Ban }
  | { name: "computerApprove"; code: string }
  | { name: "computers" }
  | { name: "manageOrder"; code: string; number: number }
  | { name: "manageProducts"; code: string }
  | { name: "manageProduct"; code: string; id?: string; setup?: true; start?: string; copied?: number }
  | { name: "manageEasyFind"; code: string; id: string; title: string }
  | { name: "manageSearches"; code: string }
  | { name: "manageShop"; code: string }
  | { name: "manageLook"; code: string; setup?: true }
  | { name: "manageDelivery"; code: string; setup?: true }
  | { name: "manageTeam"; code: string }
  | { name: "manageMember"; code: string; userId: number }
  | { name: "manageInvite"; code: string }
  | { name: "manageSetup"; code: string }
  | { name: "manageSetupLink"; code: string; setup?: true }
  | { name: "manageContact"; code: string; setup?: true }
  | { name: "managePause"; code: string }
  | { name: "manageBlocks"; code: string }
  | { name: "managePolicies"; code: string }
  | { name: "manageShare"; code: string }
  | { name: "manageSearch"; code: string }
  | { name: "manageBilling"; code: string }
  | { name: "managePay"; code: string }
  | { name: "join"; token: string }
  | { name: "apply" }
  | { name: "adminHome" }
  | { name: "adminShops"; status?: ShopFilter }
  | { name: "adminShop"; id: number }
  | { name: "adminOrders"; status?: OrderFilter }
  | { name: "adminOrder"; id: number }
  | { name: "adminBuyers"; joined?: "today" | "month" }
  | { name: "adminBuyer"; id: number }
  | { name: "adminBlocks" }
  | { name: "adminReports" }
  | { name: "adminStaff" }
  | { name: "adminStaffMember"; userId: number }
  | { name: "adminStaffInvite" }
  | { name: "adminRecord" }
  | { name: "adminSwitches" }
  | { name: "adminKinds" }
  | { name: "adminSearches" }
  | { name: "adminSame" }
  | { name: "adminKind"; key?: string }
  | { name: "adminMessages" }
  | { name: "adminSettings" }
  | { name: "adminSetting"; key: "cities" | "ask_reasons" | "decline_reasons" | "support_contact" }
  | { name: "adminBuyerReports" }
  | { name: "adminBuyerReport"; id: number }
  | { name: "adminStuck" }
  | { name: "help" }
  | { name: "report"; code: string; product?: string; title: string }
  | { name: "shopList"; code: string; part: string; draft?: boolean }
  | { name: "shopAbout"; code: string }
  | { name: "deleted" }
  | { name: "staffJoin"; token: string }
  | { name: "adminRequests" }
  | { name: "adminSearch" }
  | { name: "adminRequest"; id: number }
  | { name: "adminPaper"; id: number; kind: "licence" | "id" | "shop" | "receipt"; title: string }
  | { name: "adminBilling" }
  | { name: "adminPlan"; id?: number }
  | { name: "adminPayments"; tab?: PaymentTab }
  | { name: "adminPayment"; id: number }
  | { name: "adminReceipt"; id: number; title: string }
  | { name: "adminDecide"; id: number; kind: "ask" | "decline"; shopName: string; feeWaiting?: boolean }
  | { name: "language" }
  | { name: "menu"; area: MenuArea; code?: string }
  | { name: "settings" }
  | { name: "forYou" }
  | { name: "appearance" }
  | { name: "message"; title: string; text?: string }
  | { name: "market" }
  | { name: "marketSearch"; look?: string }
  | { name: "photoSearch" }
  | { name: "marketCategories" }
  | { name: "marketShops" }
  | { name: "marketOrders" }
  /** Saved items, and one cart and checkout for all shops (views/BuyViews.tsx). */
  | { name: "saved" }
  | { name: "marketCart"; missing?: string[] }
  | { name: "marketCheckout" }
  | { name: "marketOrdered"; orders: Placed[] }
  | { name: "reviews"; code: string }
  | { name: "rate"; code: string; id: string }
  | { name: "manageReviews"; code: string }
  | { name: "adminShopReviews"; id: number; shopName: string }
  | { name: "adminShopDelete"; id: number }
  | { name: "adminShopProducts"; id: number; shopName: string; shopType: string; canDelete: boolean }
  | { name: "alerts" }
  /** Deals day, Wholesale prices, Share and earn (2 Jan 2027). */
  | { name: "marketDeals" }
  | { name: "marketWholesale" }
  | { name: "myEarnings" }
  | { name: "myEarningsReceipt"; id: number }
  | { name: "manageWholesale"; code: string; id: string }
  | { name: "manageDeals"; code: string }
  | { name: "manageDeal"; code: string; id: number }
  | { name: "manageDealAdd"; code: string; id: number }
  | { name: "manageDealTop"; code: string; id: number; item: number }
  | { name: "manageEarn"; code: string }
  | { name: "manageEarnPay"; code: string; ref: number }
  | { name: "adminDeals" }
  | { name: "adminDeal"; id: number }
  | { name: "adminDealEdit"; id?: number }
  | { name: "adminEarn" }
  | { name: "following" }
  | { name: "managePost"; code: string }
  | { name: "manageVerify"; code: string }
  | { name: "adminVerifyList" }
  | { name: "adminVerify"; id: number }
  | { name: "adminVerifyRules" }
  | { name: "manageAds"; code: string }
  | { name: "managePromote"; code: string; again?: PromoteStart }
  | { name: "adminAds" }
  | { name: "adminAd"; id: number }
  | { name: "adminAdPlace"; place: AdPlace }
  | { name: "adminHouseBanner" }
  | { name: "alert"; id: number }
  | { name: "alertEdit"; id?: number; label?: string; price?: number | null; find?: AlertFind }
  /** Selling without a shop, questions, an item's reviews, problems with an order (2 Jan 2027). */
  | { name: "marketThings"; q?: string }
  | { name: "marketThing"; id: string }
  | { name: "marketSell" }
  | { name: "marketSellId" }
  | { name: "marketSellForm"; id?: string }
  | { name: "marketSellOne"; id: string }
  | { name: "marketQuestions" }
  | { name: "marketQuestion"; id: number }
  | { name: "marketAsk"; about: QuestionAbout }
  | { name: "marketReport"; thing?: string; talk?: number; title: string }
  | { name: "itemReviews"; code: string; id: string }
  | { name: "problem"; code: string; id: string }
  | { name: "manageQuestions"; code: string }
  | { name: "manageQuestion"; code: string; id: number }
  | { name: "manageProblems"; code: string }
  | { name: "adminThings" }
  | { name: "adminThing"; id: number }
  | { name: "adminIds" }
  | { name: "adminId"; id: number }
  | { name: "adminIdPhoto"; id: number }
  | { name: "adminProblems" }
  | { name: "adminProblem"; id: number };

export interface Nav {
  go: (r: Route) => void;
  replace: (r: Route) => void;
  back: () => void;
  /** Back to this page if it is open below (closing the pages above it), else start again from it. */
  backTo: (r: Route) => void;
  /** Back one page, which then shows this instead: new filters for the results under it. */
  backWith: (r: Route) => void;
  /** A tab: in this page's place, or back to it when it is right below. */
  tab: (r: Route) => void;
}

/** Exchanges Telegram's signed data for an API session, and finds the saved language. */
async function openSession(initData: string) {
  const res = await api<{ token: string; entry: Entry; me: Me }>("/session", { body: { initData } });
  setToken(res.token);
  void loadKinds(); // what shops sell (kinds.png), needed by most pages
  const saved = (res.me.language ?? (await storageGet("language"))) as Language | null;
  // A language no longer offered (Afaan Oromoo, until it is written) is asked for again.
  const language = saved && LANGUAGES.some((l) => l.id === saved) ? saved : null;
  return { ...res, language };
}

/** Read once at start: Telegram passes the signed data in the launch address. */
function launchData(): string | null {
  startTelegram();
  return rawInitData();
}

type PageMotion = "push" | "pop" | "none";

export function App() {
  const [initData] = useState(launchData);
  // yenestore.net/manage in a browser: the computer version (lib/computer.ts).
  const [pc] = useState(() => !initData && onComputer());
  const [state, setState] = useState<"loading" | "ready" | "outside" | "error" | "signin">(() =>
    initData ? "loading" : !pc ? "outside" : startComputer() ? "loading" : "signin",
  );
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState("");
  const [me, setMe] = useState<Me | null>(null);
  const kinds = useKinds();
  // The black splash stays until sign-in is done (or failed), so no second loading screen shows.
  useEffect(() => {
    if (state !== "loading") hideSplash();
  }, [state]);
  const [stack, setStack] = useState<Route[]>([]);
  const [needLanguage, setNeedLanguage] = useState(false);
  const [shops, setShops] = useState<Record<string, ShopPage>>({});
  const [carts, setCarts] = useState<Record<string, CartItem[]>>({});

  const [attempt, setAttempt] = useState(0);
  // The session lasts an hour without use. While the app is on screen a light request every ten
  // minutes keeps it going; when it has run out, one clear page says so.
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    onSessionEnded(() => {
      if (!pc) return setEnded(true);
      forgetComputer();
      allowLeave();
      setSignedOut(true);
      setState("signin");
    });
    const ping = () => {
      if (document.visibilityState === "visible" && hasSession()) void api("/me").catch(() => {});
    };
    const timer = setInterval(ping, 10 * 60_000);
    document.addEventListener("visibilitychange", ping);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ping);
    };
  }, [pc]);
  // Where each page below the top one was scrolled to, so back returns to the same place.
  const scrolls = useRef<number[]>([]);
  // How deep the stack is, counted at every tap (not after drawing), so two quick taps
  // in a row still save and restore the right page's place. Read only in taps.
  const depth = useRef(1);
  useEffect(() => {
    if (!initData) return;
    let alive = true;
    openSession(initData).then(
      (res) => {
        if (!alive) return;
        setToken(res.token);
        setMe(res.me);
        if (res.language) setLanguage(res.language);
        setNeedLanguage(!res.language);
        // A link that opens deep starts with pages under it: Back counts them too.
        const start = stackFor(res.entry, res.me);
        depth.current = start.length;
        scrolls.current = [];
        setStack(start);
        setState("ready");
      },
      (err: unknown) => {
        if (!alive) return;
        setError(err instanceof ApiError ? err.message : t().openFromTelegram);
        setState("error");
      },
    );
    return () => {
      alive = false;
    };
  }, [initData, attempt]);

  /** Signed in on the computer: the page its address asks for, in the shop they used last. */
  const openComputer = useCallback((next: Me) => {
    void loadKinds();
    setMe(next);
    const saved = next.language;
    if (saved && LANGUAGES.some((l) => l.id === saved)) setLanguage(saved);
    const shop = shopAtStart(next);
    depth.current = 1;
    scrolls.current = [];
    setStack([shop ? routeAt(window.location.pathname, shop) : { name: "managePick" }]);
    setState("ready");
  }, []);
  // The page was loaded again with the session still in this tab.
  useEffect(() => {
    if (!pc || !hasSession()) return;
    let alive = true;
    api<Me>("/me").then(
      (next) => alive && openComputer(next),
      (err: unknown) => {
        // 401 already went to the sign-in page.
        if (!alive || (err instanceof ApiError && err.status === 401)) return;
        setError(err instanceof ApiError ? err.message : t().errSomething);
        setState("error");
      },
    );
    return () => {
      alive = false;
    };
  }, [pc, attempt, openComputer]);
  // The address follows the page, so loading it again, or Back, lands in the same place.
  const at = pc && state === "ready" ? pageOf(stack) : null;
  useEffect(() => {
    const path = at ? `/manage/${at}` : null;
    if (path && window.location.pathname !== path) window.history.pushState(null, "", path);
  }, [at]);

  const route = stack[stack.length - 1];
  // How the current page arrived: slid in from the right (go), back from the left (back),
  // or in place (replace, as switching tabs on an iPhone).
  const [motion, setMotion] = useState<PageMotion>("none");
  // The stack as last drawn, for backTo (read only in taps).
  const stackNow = useRef(stack);
  useLayoutEffect(() => {
    stackNow.current = stack;
  }, [stack]);
  // "Leave without saving?": the move that waits for their answer.
  const [leaving, setLeaving] = useState<null | (() => void)>(null);
  // Moves inside a page (a sign-up step's Back) ask the same question as page changes.
  useEffect(() => {
    setLeaveAsker((move) => {
      if (!leaveBlocked()) return move();
      setLeaving(() => () => {
        allowLeave();
        move();
      });
    });
    return () => setLeaveAsker(null);
  }, []);
  const nav: Nav = useMemo(() => {
    const raw: Nav = {
      go: (r) => {
        cancelRestoreScroll();
        scrolls.current[depth.current - 1] = window.scrollY;
        depth.current += 1;
        setStack((s) => [...s, r]);
        setMotion("push");
        window.scrollTo(0, 0);
      },
      replace: (r) => {
        cancelRestoreScroll();
        setStack((s) => [...s.slice(0, -1), r]);
        setMotion("none");
        window.scrollTo(0, 0);
      },
      back: () => {
        if (depth.current <= 1) return;
        depth.current -= 1;
        restoreScroll(scrolls.current[depth.current - 1] ?? 0);
        setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
        setMotion("pop");
      },
      backTo: (r) => {
        cancelRestoreScroll();
        const s = stackNow.current;
        const key = JSON.stringify(r);
        // The nearest copy (a page can be open twice, e.g. the shop opened again from Look).
        let at = -1;
        for (let i = s.length - 1; i >= 0; i--) {
          if (JSON.stringify(s[i]) === key) {
            at = i;
            break;
          }
        }
        if (at >= 0 && at < s.length - 1) {
          depth.current = at + 1;
          restoreScroll(scrolls.current[at] ?? 0);
          setStack(s.slice(0, at + 1));
          setMotion("pop");
        } else {
          depth.current = 1;
          scrolls.current = [];
          setStack([r]);
          setMotion("none");
          window.scrollTo(0, 0);
        }
      },
      backWith: (r) => {
        if (depth.current <= 1) return raw.replace(r);
        cancelRestoreScroll();
        depth.current -= 1;
        setStack((s) => [...s.slice(0, -2), r]);
        setMotion("pop");
        window.scrollTo(0, 0);
      },
      tab: (r) => {
        const under = stackNow.current.at(-2);
        const codeOf = (x: Route) => ("code" in x ? x.code : undefined);
        if (under?.name === r.name && codeOf(under) === codeOf(r)) raw.back();
        else raw.replace(r);
      },
    };
    // Any move away from a form with unsaved changes asks first.
    const ask = (move: () => void) => {
      if (!leaveBlocked()) return move();
      setLeaving(() => () => {
        allowLeave();
        move();
      });
    };
    return {
      go: (r) => ask(() => raw.go(r)),
      replace: (r) => ask(() => raw.replace(r)),
      back: () => ask(() => raw.back()),
      backTo: (r) => ask(() => raw.backTo(r)),
      backWith: (r) => ask(() => raw.backWith(r)),
      tab: (r) => ask(() => raw.tab(r)),
    };
  }, []);

  /**
   * Setting up a shop (owner, 27 Dec: "save should take them to the next step"): after a step
   * opened from the checklist is saved, the next one opens in its place, so Back still returns to
   * the checklist. Link, then look, then whichever of product, delivery and contact aren't done;
   * after the last, the checklist, with Open shop ready.
   */
  // One move at a time: a second tap while the next step loads does nothing.
  const setupMoving = useRef<Promise<void> | null>(null);
  const goSetupNext = useCallback(
    (
      code: string,
      after: "link" | "look" | "product" | "delivery" | "contact",
      // "go" when the checklist is already back on top (a new link starts again from it).
      move: "replace" | "go" = "replace",
    ): Promise<void> => {
      if (setupMoving.current) return setupMoving.current;
      // The page this move starts from. If someone has gone elsewhere while the step loaded
      // (Back, or a step tapped on the checklist), nothing moves.
      const from = JSON.stringify(move === "go" ? { name: "manageSetup", code } : stackNow.current.at(-1));
      const run = async () => {
        const order = ["link", "look", "product", "delivery", "contact"] as const;
        const [s, off] = await Promise.all([
          api<Setup>(`/manage/${code}/setup`).catch(() => null),
          offFeatures(),
        ]);
        // After backTo the drawn stack is updated on the next draw; wait for it.
        // (A hidden Mini App pauses animation frames, so a short timer stands in.)
        await new Promise<void>((r) => {
          requestAnimationFrame(() => r());
          setTimeout(r, 100);
        });
        if (JSON.stringify(stackNow.current.at(-1)) !== from) return;
        // What was just saved is saved: going on never asks "leave without saving?".
        allowLeave();
        const rest = order.slice(order.indexOf(after) + 1);
        // If the checklist can't be read, go on in the fixed order rather than look like Back.
        const next = !s
          ? rest[0]
          : s.status === "setup"
            ? rest.find((k) => k === "look" || !s.required[k])
            : undefined;
        if (!next) return nav.backTo({ name: "manageSetup", code });
        const routes = {
          link: { name: "manageSetupLink", code, setup: true },
          look: { name: "manageLook", code, setup: true },
          // As on the checklist: while adding products is paused, the list explains why.
          product: off.has("products")
            ? { name: "manageProducts", code }
            : { name: "manageProduct", code, setup: true },
          delivery: { name: "manageDelivery", code, setup: true },
          contact: { name: "manageContact", code, setup: true },
        } as const satisfies Record<(typeof order)[number], Route>;
        if (move === "go") nav.go(routes[next]);
        else nav.replace(routes[next]);
      };
      const p = run().finally(() => {
        setupMoving.current = null;
      });
      setupMoving.current = p;
      return p;
    },
    [nav],
  );

  useEffect(() => (stack.length > 1 ? showBackButton(nav.back) : undefined), [stack.length, nav]);
  // Outside Telegram there is no Back button. While developing, Escape goes back.
  useEffect(() => {
    if (!import.meta.env.DEV || isInTelegram()) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") nav.back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [nav]);

  useEffect(() => {
    if (!pc) return;
    const onBack = () => {
      const now = stackNow.current.at(-1);
      const shop = me?.shops.find((s) => now && "code" in now && s.code === now.code);
      const page = pageOf(stackNow.current);
      // Inside a page (one product, a form) Back goes to its list; the address stays the same.
      const inside = stackNow.current.length > 1;
      const asked = window.location.pathname;
      // A page opened from another menu page has its own address: the browser is already there.
      const stays = inside && pageOf(stackNow.current.slice(0, -1)) === page;
      if (page && (stays || leaveBlocked())) window.history.pushState(null, "", `/manage/${page}`);
      if (inside) return nav.back();
      if (shop) nav.backTo(routeAt(asked, shop));
    };
    // The browser asks before a tab with something unsaved is closed or loaded again.
    const onClose = (e: BeforeUnloadEvent) => {
      if (leaveBlocked()) e.preventDefault();
    };
    window.addEventListener("popstate", onBack);
    window.addEventListener("beforeunload", onClose);
    return () => {
      window.removeEventListener("popstate", onBack);
      window.removeEventListener("beforeunload", onClose);
    };
  }, [pc, me, nav]);

  // The shop's colour (plan: one accent per shop).
  const code = route && "code" in route && route.name !== "computerApprove" ? route.code : undefined;
  const shopPage = code ? shops[code] : undefined;
  // Owner screens use the colour of the shop they manage, so they look like that shop too.
  const managedColour = code ? me?.shops.find((s) => s.code === code)?.accentColor : undefined;
  const theme = useTheme();
  useEffect(() => {
    // On a computer the side menu keeps the shop's own colour; the page editor's phone paints itself.
    const chosen = pc ? managedColour : (shopPage?.shop.accentColor ?? managedColour);
    const color = accentFor(chosen, theme);
    document.documentElement.style.setProperty("--a", color);
    document.documentElement.style.setProperty("--a-ink", textAccent(chosen, theme));
    document.documentElement.style.setProperty("--at", tint(color, theme));
  }, [pc, shopPage?.shop.accentColor, managedColour, theme]);

  // Each shop's cart is read from the phone once. Nothing is written over it before that.
  const cartsRead = useRef(new Map<string, Promise<void>>());
  const [cartsReady, setCartsReady] = useState(false);
  const needCart = useCallback((c: string) => {
    const reading =
      cartsRead.current.get(c) ??
      loadCart(c).then((items) => setCarts((s) => (s[c] ? s : { ...s, [c]: items })));
    cartsRead.current.set(c, reading);
    return reading;
  }, []);
  // The marketplace's Cart tab counts every shop's cart.
  const buying = state === "ready" && !pc;
  useEffect(() => {
    if (!buying) return;
    void loadCarts()
      .then((all) => {
        for (const c of Object.keys(all))
          if (!cartsRead.current.has(c)) cartsRead.current.set(c, Promise.resolve());
        setCarts((s) => ({ ...all, ...s }));
      })
      .finally(() => setCartsReady(true));
  }, [buying]);
  const loadShop = useCallback(
    async (c: string) => {
      const page = await api<ShopPage>(`/shops/${c}`);
      setShops((s) => ({ ...s, [c]: page }));
      await needCart(c);
      return page;
    },
    [needCart],
  );

  const updateCart = useCallback(
    (c: string, fn: (items: CartItem[]) => CartItem[]) =>
      void needCart(c).then(() =>
        setCarts((s) => {
          const next = fn(s[c] ?? []);
          void saveCart(c, next);
          return { ...s, [c]: next };
        }),
      ),
    [needCart],
  );

  const chooseLanguage = async (l: Language) => {
    setLanguage(l);
    setNeedLanguage(false);
    void storageSet("language", l);
    await api("/me/language", { method: "PUT", body: { language: l } }).catch(() => {});
  };

  if (ended)
    return (
      <Center
        brand
        title={t().sessionEnded}
        text={t().sessionEndedText}
        action={isInTelegram() ? { label: t().closeApp, onClick: closeApp } : undefined}
      />
    );
  if (state === "signin")
    return (
      <ComputerSignIn
        out={signedOut}
        onIn={(token, next) => {
          setToken(token);
          setSignedOut(false);
          openComputer(next);
        }}
      />
    );
  if (state === "loading") return <Center brand title={t().loading} />;
  if (state === "outside") return <Center brand title="Yene Store" text={t().openFromTelegram} />;
  if (state === "error" || !me || !route)
    return (
      <Center
        brand
        title={error || t().openFromTelegram}
        action={{
          label: t().tryAgain,
          onClick: () => {
            setState("loading");
            setAttempt((n) => n + 1);
          },
        }}
      />
    );
  if (needLanguage) return <LanguageView onPick={(l) => void chooseLanguage(l)} />;

  const cart = code ? (carts[code] ?? []) : [];
  const allInCarts = Object.values(carts).reduce((n, items) => n + cartCount(items), 0);
  // Cars, rentals and houses take requests, not orders: the owner's first tab shows them.
  const askShop = (c: string) => kindFor(me?.shops.find((s) => s.code === c)?.type, kinds)?.mode === "ask";
  const tabs = (active: BuyerTab, c: string) => (
    <TabBar
      active={active}
      cartCount={cart.reduce((n, i) => n + i.qty, 0)}
      ask={shops[c]?.shop.kind?.mode === "ask"}
      onPick={(tab) => {
        const look = tab === "search" ? lastLook(c) : undefined;
        nav.tab({ name: tab, code: c, ...(look ? { look } : {}) } as Route);
      }}
      onExplore={shops[c]?.shop.otherShops === true ? () => nav.go({ name: "market" }) : undefined}
    />
  );

  // At a desk the side menu takes their place.
  const manageTabs = (active: ManageTab, c: string) =>
    pc ? null : (
      <ManageTabBar
        active={active}
        ask={askShop(c)}
        money={me?.shops.find((s) => s.code === c)?.role !== "staff"}
        onPick={(tab) =>
          nav.replace({
            name: (
              {
                home: "manageHome",
                orders: "manage",
                products: "manageProducts",
                money: "manageMoney",
                shop: "manageShop",
              } as const
            )[tab],
            code: c,
          })
        }
      />
    );

  const adminTabs = (active: AdminTab) => (
    <AdminTabBar
      active={active}
      showRequests={me.platformRole !== "support"}
      onPick={(tab) =>
        nav.replace(
          tab === "dashboard"
            ? { name: "adminHome" }
            : tab === "requests"
              ? { name: "adminRequests" }
              : tab === "search"
                ? { name: "adminSearch" }
                : { name: "adminShops" },
        )
      }
    />
  );

  const roleAt = (c: string) =>
    (me.shops.find((s) => s.code === c)?.role ?? "staff") as "owner" | "manager" | "staff";

  // Arrow, not a function declaration, so TypeScript keeps route and me narrowed inside.
  const page = () => {
    if (pc) {
      if (PHONE_ONLY.has(route.name)) return <Center title={td().phoneOnly} text={td().phoneOnlyText} />;
      if (route.name === "manageMoney") return <DeskMoneyView code={route.code} nav={nav} />;
      if (route.name === "manageProducts")
        return <DeskProductsView code={route.code} nav={nav} ask={askShop(route.code)} />;
      if (route.name === "managePage")
        return (
          <DeskPageView
            code={route.code}
            me={me}
            nav={nav}
            loadShop={loadShop}
            onPublished={() => void loadShop(route.code).catch(() => {})}
          />
        );
    }
    const allowBot = () => setMe({ ...me, canMessage: true });
    switch (route.name) {
      case "home":
        return <HomeView nav={nav} isAdmin={me.isAdmin} />;
      case "market":
        return (
          <>
            {/* Draws its own tab bar: none while the marketplace is switched off. */}
            <MarketHomeView me={me} nav={nav} />
          </>
        );
      case "marketSearch":
        return (
          <>
            <MarketFindView look={route.look} me={me} nav={nav} />
            <MarketTabBar active="marketSearch" nav={nav} />
          </>
        );
      case "photoSearch":
        return <PhotoSearchView nav={nav} />;
      case "marketCategories":
        return <CategoriesView nav={nav} />;
      case "findFilters":
        return <FiltersView of={route.of} look={route.look} code={route.code} nav={nav} />;
      case "forYou":
        return <ForYouView nav={nav} />;
      case "marketShops":
        return (
          <>
            <MarketShopsView nav={nav} />
            <MarketTabBar active="marketShops" nav={nav} />
          </>
        );
      case "marketOrders":
        return (
          <>
            <MarketOrdersView nav={nav} onUpdate={updateCart} carts={carts} />
            <MarketTabBar active="marketOrders" nav={nav} />
          </>
        );
      case "alerts":
        return <AlertsView nav={nav} />;
      case "saved":
        return (
          <>
            <SavedView nav={nav} onAdd={updateCart} carts={carts} />
            <MarketTabBar active="market" nav={nav} />
          </>
        );
      case "marketCart":
        return (
          <>
            <MarketCartView
              carts={carts}
              ready={cartsReady}
              missing={route.missing}
              nav={nav}
              onUpdate={updateCart}
            />
            <MarketTabBar active="marketCart" nav={nav} />
          </>
        );
      case "marketCheckout":
        return (
          <MarketCheckoutView
            carts={carts}
            ready={cartsReady}
            me={me}
            setMe={setMe}
            nav={nav}
            onUpdate={updateCart}
          />
        );
      case "marketOrdered":
        return <OrderedView orders={route.orders} me={me} nav={nav} />;
      case "marketDeals":
        return (
          <>
            <MarketDealsView nav={nav} />
            <MarketTabBar active="market" nav={nav} />
          </>
        );
      case "marketWholesale":
        return (
          <>
            <WholesaleListView nav={nav} />
            <MarketTabBar active="market" nav={nav} />
          </>
        );
      case "myEarnings":
        return <MyEarningsView nav={nav} />;
      case "myEarningsReceipt":
        return <AdminPaperView path={`/me/earnings/payouts/${route.id}/receipt`} title={tds().receipt} />;
      case "manageWholesale":
        return <WholesaleView code={route.code} id={route.id} nav={nav} />;
      case "manageDeals":
        return <DealDaysView code={route.code} nav={nav} tabs={manageTabs("shop", route.code)} />;
      case "manageDeal":
        return <DealDayView code={route.code} id={route.id} nav={nav} />;
      case "manageDealAdd":
        return <DealAddView code={route.code} id={route.id} nav={nav} />;
      case "manageDealTop":
        return <DealTopView code={route.code} id={route.id} item={route.item} nav={nav} />;
      case "manageEarn":
        return <ShareEarnView code={route.code} nav={nav} tabs={manageTabs("shop", route.code)} />;
      case "manageEarnPay":
        return <EarnPayView code={route.code} refId={route.ref} nav={nav} />;
      case "adminDeals":
        return <AdminDealsView me={me} nav={nav} tabs={adminTabs("dashboard")} />;
      case "adminDeal":
        return <AdminDealView id={route.id} nav={nav} />;
      case "adminDealEdit":
        return <AdminDealEditView id={route.id} nav={nav} />;
      case "adminEarn":
        return <AdminEarnView nav={nav} tabs={adminTabs("dashboard")} />;
      case "following":
        return <FollowingView nav={nav} />;
      case "managePost":
        return (
          <PostView
            code={route.code}
            isOwner={me.shops.find((s) => s.code === route.code)?.role === "owner"}
            nav={nav}
          />
        );
      case "alert":
        return <AlertView id={route.id} nav={nav} />;
      case "manageVerify":
        return <OwnerVerifyView code={route.code} />;
      case "adminVerifyList":
        return <AdminVerifyListView nav={nav} />;
      case "adminVerify":
        return <AdminVerifyView id={route.id} nav={nav} />;
      case "adminVerifyRules":
        return <AdminVerifyRulesView nav={nav} />;
      case "manageAds":
        return <ManageAdsView code={route.code} me={me} nav={nav} />;
      case "managePromote":
        return <PromoteView code={route.code} nav={nav} again={route.again} />;
      case "adminAds":
        return <AdminAdsView me={me} nav={nav} />;
      case "adminAd":
        return <AdminAdView id={route.id} nav={nav} />;
      case "adminAdPlace":
        return <AdminAdPlaceView place={route.place} nav={nav} />;
      case "adminHouseBanner":
        return <AdminHouseBannerView nav={nav} />;
      case "alertEdit":
        return (
          <AlertEditView
            id={route.id}
            label={route.label}
            price={route.price}
            find={route.find}
            me={me}
            nav={nav}
          />
        );
      case "reviews":
        return <ReviewsView code={route.code} shopName={shopPage?.shop.name ?? ""} />;
      case "rate":
        return <RateView code={route.code} id={route.id} shopName={shopPage?.shop.name ?? ""} nav={nav} />;
      case "manageReviews":
        return <ManageReviewsView code={route.code} me={me} />;
      case "adminShopReviews":
        return <AdminShopReviewsView id={route.id} shopName={route.shopName} me={me} />;
      case "adminHome":
        return (
          <>
            <AdminHomeView me={me} nav={nav} />
            {adminTabs("dashboard")}
          </>
        );
      case "adminShops":
        return (
          <>
            <AdminShopsView nav={nav} status={route.status} />
            {adminTabs("shops")}
          </>
        );
      case "adminSearch":
        return (
          <>
            <AdminSearchView nav={nav} />
            {adminTabs("search")}
          </>
        );
      case "adminShop":
        return <AdminShopView id={route.id} nav={nav} />;
      case "adminShopDelete":
        return <AdminShopDeleteView id={route.id} nav={nav} />;
      case "adminShopProducts":
        return (
          <AdminShopProductsView
            id={route.id}
            shopName={route.shopName}
            shopType={route.shopType}
            canDelete={route.canDelete}
          />
        );
      case "adminOrders":
        return <AdminOrdersView nav={nav} status={route.status} />;
      case "adminOrder":
        return <AdminOrderView id={route.id} nav={nav} />;
      case "adminBuyers":
        return <AdminBuyersView nav={nav} joined={route.joined} />;
      case "adminBuyer":
        return <AdminBuyerView id={route.id} nav={nav} />;
      case "adminBlocks":
        return <AdminBlocksView />;
      case "adminReports":
        return <AdminReportsView me={me} setMe={setMe} nav={nav} />;
      case "adminBuyerReports":
        return <AdminBuyerReportsView nav={nav} />;
      case "adminBuyerReport":
        return <AdminBuyerReportView id={route.id} me={me} nav={nav} />;
      case "adminStuck":
        return <AdminStuckView me={me} />;
      case "help":
        return <HelpView />;
      case "report":
        return <ReportView code={route.code} product={route.product} title={route.title} />;
      case "deleted":
        return (
          <Center
            title={t().accountDeleted}
            text={t().accountDeletedSub}
            action={isInTelegram() ? { label: t().closeApp, onClick: closeApp } : undefined}
          />
        );
      case "adminStaff":
        return <AdminStaffView nav={nav} />;
      case "adminStaffMember":
        return <AdminStaffMemberView userId={route.userId} nav={nav} />;
      case "adminStaffInvite":
        return <AdminStaffInviteView />;
      case "adminRecord":
        return <AdminRecordView />;
      case "adminSwitches":
        return <AdminSwitchesView />;
      case "adminSearches":
        return <AdminSearchesView me={me} nav={nav} />;
      case "adminSame":
        return <AdminSameView me={me} />;
      case "adminKinds":
        return <AdminKindsView nav={nav} />;
      case "adminKind":
        return <AdminKindView nav={nav} kindKey={route.key} />;
      case "adminMessages":
        return <AdminMessagesView />;
      case "adminSettings":
        return <AdminSettingsView nav={nav} />;
      case "adminSetting":
        return <AdminSettingView settingKey={route.key} nav={nav} />;
      case "staffJoin":
        return (
          <StaffJoinView
            token={route.token}
            nav={nav}
            onJoined={(next) => {
              setMe(next);
              nav.replace({ name: "adminHome" });
            }}
          />
        );
      case "adminRequests":
        return (
          <>
            <AdminRequestsView nav={nav} />
            {adminTabs("requests")}
          </>
        );
      case "adminRequest":
        return <AdminRequestView id={route.id} nav={nav} />;
      case "adminPaper":
        return (
          <AdminPaperView path={`/admin/requests/${route.id}/papers/${route.kind}`} title={route.title} />
        );
      case "adminReceipt":
        return <AdminPaperView path={`/admin/payments/${route.id}/receipt`} title={route.title} />;
      case "adminBilling":
        return <AdminBillingView nav={nav} />;
      case "adminPlan":
        return <AdminPlanView id={route.id} nav={nav} />;
      case "adminPayments":
        return <AdminPaymentsView nav={nav} tab={route.tab} />;
      case "adminPayment":
        return <AdminPaymentView id={route.id} me={me} nav={nav} />;
      case "adminDecide":
        return (
          <AdminDecideView
            id={route.id}
            kind={route.kind}
            shopName={route.shopName}
            feeWaiting={route.feeWaiting === true}
            nav={nav}
          />
        );
      case "apply":
        return <ApplyView me={me} setMe={setMe} nav={nav} />;
      case "menu":
        return (
          <MenuView
            me={me}
            area={route.area}
            code={route.code}
            nav={nav}
            // The way to the marketplace, unless this shop's plan hides other shops.
            showMarket={
              route.area === "home" ||
              (route.area === "buyer" && !!route.code && shops[route.code]?.shop.otherShops === true)
            }
          />
        );
      case "settings":
        return <SettingsView me={me} setMe={setMe} nav={nav} />;
      case "appearance":
        return <AppearanceView />;
      case "language":
        return (
          <LanguageView
            onPick={(l) => {
              void chooseLanguage(l);
              nav.back();
            }}
          />
        );
      case "message":
        return <Center title={route.title} text={route.text} />;
      case "shop":
        return (
          <>
            <ShopView code={route.code} page={shopPage} loadShop={loadShop} nav={nav} />
            {shopPage && tabs("shop", route.code)}
          </>
        );
      case "shopList":
        return (
          <ShopListView
            code={route.code}
            part={route.part}
            draft={route.draft}
            type={shopPage?.shop.type ?? "general"}
            nav={nav}
          />
        );
      case "shopAbout":
        return (
          <ShopAboutView
            code={route.code}
            page={shopPage}
            loadShop={loadShop}
            onReport={
              me.shops.some((s) => s.code === route.code)
                ? undefined
                : () => nav.go({ name: "report", code: route.code, title: shopPage?.shop.name ?? "" })
            }
          />
        );
      case "search":
        return (
          <>
            <ShopSearchView
              code={route.code}
              page={shopPage}
              loadShop={loadShop}
              look={route.look}
              all={route.all}
              me={me}
              nav={nav}
            />
            {shopPage && tabs("search", route.code)}
          </>
        );
      case "product":
        return (
          <ProductView
            code={route.code}
            id={route.id}
            fromMarket={route.from === "market"}
            found={route.found}
            page={shopPage}
            loadShop={loadShop}
            nav={nav}
            cartCount={route.from === "market" ? allInCarts : cart.reduce((n, i) => n + i.qty, 0)}
            onReport={
              me.shops.some((s) => s.code === route.code)
                ? undefined
                : (name) => nav.go({ name: "report", code: route.code, product: route.id, title: name })
            }
            me={me}
            setMe={setMe}
            onAdd={(item, max) => {
              if (cartFull(carts[route.code] ?? [], [item.variantId])) return false;
              updateCart(route.code, (items) =>
                addToCart(items, item, max ?? shopPage?.shop.maxQtyPerItem ?? 10),
              );
              return true;
            }}
          />
        );
      case "request":
        return (
          <RequestFormView
            code={route.code}
            id={route.id}
            page={shopPage}
            loadShop={loadShop}
            nav={nav}
            me={me}
            setMe={setMe}
          />
        );
      case "requests":
        return (
          <>
            <MyRequestsView code={route.code} type={shopPage?.shop.type} nav={nav} />
            {shopPage && tabs("requests", route.code)}
          </>
        );
      case "cart":
        return (
          <>
            <CartView
              code={route.code}
              page={shopPage}
              loadShop={loadShop}
              nav={nav}
              items={cart}
              me={me}
              setMe={setMe}
              onQty={(variantId, qty) => updateCart(route.code, (items) => setQty(items, variantId, qty))}
              onReplace={(items) => updateCart(route.code, () => items)}
            />
            {shopPage && cart.length === 0 && tabs("cart", route.code)}
          </>
        );
      case "orders":
        return (
          <>
            <OrdersView code={route.code} page={shopPage} loadShop={loadShop} nav={nav} />
            {shopPage && tabs("orders", route.code)}
          </>
        );
      case "order":
        return (
          <OrderView
            code={route.code}
            id={route.id}
            fresh={route.fresh}
            page={shopPage}
            loadShop={loadShop}
            nav={nav}
            canMessage={me.canMessage}
            onAllowed={() => setMe({ ...me, canMessage: true })}
          />
        );
      case "managePick":
        return <ManagePickView me={me} nav={nav} />;
      case "manage":
        return (
          <>
            {askShop(route.code) ? (
              <ShopRequestsView code={route.code} />
            ) : (
              <ManageOrdersView code={route.code} nav={nav} />
            )}
            {manageTabs("orders", route.code)}
          </>
        );
      case "manageProducts":
        return (
          <>
            <ProductsView code={route.code} me={me} nav={nav} />
            {manageTabs("products", route.code)}
          </>
        );
      case "manageSearch":
        return <ManageSearchView code={route.code} me={me} nav={nav} />;
      case "manageHome":
        return (
          <>
            <ManageHomeView code={route.code} me={me} nav={nav} ask={askShop(route.code)} />
            {manageTabs("home", route.code)}
          </>
        );
      case "manageMoney":
        return (
          <>
            <MoneyView code={route.code} me={me} setMe={setMe} nav={nav} ask={askShop(route.code)} />
            {manageTabs("money", route.code)}
          </>
        );
      case "manageEntry":
        return <EntryView code={route.code} kind={route.kind} nav={nav} />;
      case "manageEntries":
        return <EntriesView code={route.code} nav={nav} />;
      case "manageReceipt":
        return (
          <AdminPaperView
            path={`/manage/${route.code}/entries/${route.id}/receipt`}
            title={tm().receiptPhoto}
          />
        );
      case "manageMessages":
        return <MoneySettingsView code={route.code} />;
      case "manageCredit":
        return <CreditView code={route.code} me={me} nav={nav} />;
      case "manageCreditPerson":
        return <CreditPersonView code={route.code} id={route.id} me={me} pay={route.pay} />;
      case "manageCreditAdd":
        return <CreditAddView code={route.code} nav={nav} />;
      case "manageSell":
        return <SellView code={route.code} nav={nav} ask={askShop(route.code)} credit={route.credit} />;
      case "manageDay":
        return <DayView code={route.code} nav={nav} />;
      case "manageStock":
        return <StockView code={route.code} show={route.show} nav={nav} />;
      case "manageStockItem":
        return <StockItemView code={route.code} id={route.id} nav={nav} />;
      case "managePage":
        return (
          <ShopPageView
            code={route.code}
            me={me}
            nav={nav}
            // Buyers' page is loaded again next time, with what was just published.
            onPublished={() =>
              setShops((s) => {
                const next = { ...s };
                delete next[route.code];
                return next;
              })
            }
          />
        );
      case "managePart":
        return <PartView code={route.code} id={route.id} add={route.add} nav={nav} />;
      case "managePageLook":
        return <PageLookView code={route.code} look={route.look} nav={nav} />;
      case "managePageSee":
        return <PageSeeView code={route.code} loadShop={loadShop} nav={nav} />;
      case "manageCustomers":
        return <CustomersView code={route.code} nav={nav} />;
      case "manageCustomer":
        return <CustomerView code={route.code} id={route.id} nav={nav} />;
      case "manageCodes":
        return <CodesView code={route.code} me={me} nav={nav} />;
      case "auctions":
        return <AuctionsView nav={nav} />;
      case "auction":
        return <AuctionView key={route.id} id={route.id} me={me} setMe={setMe} nav={nav} />;
      case "auctionFinish":
        return <AuctionFinishView id={route.id} me={me} setMe={setMe} nav={nav} />;
      case "myBids":
        return <MyBidsView nav={nav} />;
      case "myDeposit":
        return <MyDepositView me={me} setMe={setMe} nav={nav} />;
      case "depositPay":
        return <DepositPayView {...route} nav={nav} />;
      case "adminReturn":
        return <AdminReturnView id={route.id} nav={nav} />;
      case "group":
        return <GroupView key={route.id} id={route.id} nav={nav} />;
      case "groupJoin":
        return <GroupJoinView {...route} me={me} setMe={setMe} nav={nav} />;
      case "manageAuctions":
        return <ShopAuctionsView code={route.code} role={roleAt(route.code)} nav={nav} />;
      case "manageAuctionNew":
        return <NewAuctionView code={route.code} again={route.again} productId={route.productId} nav={nav} />;
      case "manageAuction":
        return (
          <ShopAuctionView
            key={route.id}
            code={route.code}
            id={route.id}
            note={route.note}
            role={roleAt(route.code)}
            nav={nav}
          />
        );
      case "manageGroups":
        return <ShopGroupsView code={route.code} role={roleAt(route.code)} nav={nav} />;
      case "manageGroup":
        return <GroupOfferView code={route.code} id={route.id} nav={nav} />;
      case "adminAuctions":
        return <AdminAuctionsView nav={nav} />;
      case "adminBans":
        return <AdminBansView user={route.user} shop={route.shop} title={route.title} nav={nav} />;
      case "adminBan":
        return <AdminBanView {...route} nav={nav} />;
      case "adminBanChange":
        return <AdminBanChangeView ban={route.ban} nav={nav} />;
      case "manageCategories":
        return <ShopCategoriesView code={route.code} />;
      case "manageFromPosts":
        return <FromPostsView code={route.code} nav={nav} />;
      case "manageFromPost":
        return <FromPostView code={route.code} id={route.id} tab={route.tab} nav={nav} />;
      case "manageChannels":
        return <ChannelsView code={route.code} nav={nav} />;
      case "manageChannel":
        return <ChannelView code={route.code} id={route.id} nav={nav} />;
      case "manageChannelFollow":
        return <FollowPostView code={route.code} id={route.id} me={me} nav={nav} />;
      case "manageChannelPosts":
        return <ChannelPostsView code={route.code} id={route.id} />;
      case "computerApprove":
        return <ComputerApproveView code={route.code} nav={nav} />;
      case "computers":
        return <ComputersView />;
      case "manageCodeAdd":
        return <CodeAddView code={route.code} nav={nav} />;
      case "manageSearches":
        return <OwnerSearchesView code={route.code} me={me} nav={nav} />;
      case "manageEasyFind":
        return <EasyToFindView code={route.code} id={route.id} title={route.title} me={me} nav={nav} />;
      case "manageProduct":
        return (
          <ProductEditView
            key={route.id ?? "new"}
            code={route.code}
            id={route.id}
            start={route.start}
            copied={route.copied}
            me={me}
            nav={nav}
            onDone={route.setup ? () => goSetupNext(route.code, "product") : undefined}
          />
        );
      case "manageShop":
        return (
          <>
            <ManageShopView code={route.code} me={me} nav={nav} />
            {manageTabs("shop", route.code)}
          </>
        );
      case "manageLook":
        return (
          <LookView
            code={route.code}
            me={me}
            onContinue={route.setup ? () => goSetupNext(route.code, "look") : undefined}
            onPublished={(look) => {
              // The shop page buyers see is loaded again next time; owner screens show the new look now.
              setShops((s) => {
                const next = { ...s };
                delete next[route.code];
                return next;
              });
              setMe(
                (m) =>
                  m && {
                    ...m,
                    shops: m.shops.map((s) =>
                      s.code === route.code
                        ? {
                            ...s,
                            name: look.name,
                            accentColor: look.accentColor,
                            logoUrl: look.logo?.url ?? null,
                          }
                        : s,
                    ),
                  },
              );
            }}
          />
        );
      case "manageDelivery":
        return (
          <DeliveryView
            code={route.code}
            me={me}
            onContinue={route.setup ? () => goSetupNext(route.code, "delivery") : undefined}
            // The shop page buyers see is loaded again next time, with the new areas and fees.
            onSaved={() =>
              setShops((s) => {
                const next = { ...s };
                delete next[route.code];
                return next;
              })
            }
          />
        );
      case "manageTeam":
        return <TeamView code={route.code} me={me} nav={nav} />;
      case "manageMember":
        return <MemberView code={route.code} userId={route.userId} nav={nav} />;
      case "manageInvite":
        return <InviteView code={route.code} me={me} />;
      case "join":
        return (
          <JoinView
            token={route.token}
            nav={nav}
            onJoined={(next, code) => {
              setMe(next);
              nav.replace({ name: "manageHome", code });
            }}
          />
        );
      case "manageOrder":
        return (
          <ManageOrderView
            code={route.code}
            number={route.number}
            canBlock={["owner", "manager"].includes(me.shops.find((s) => s.code === route.code)?.role ?? "")}
            onOpenBlocks={() => nav.go({ name: "manageBlocks", code: route.code })}
          />
        );
      case "manageBlocks":
        return <BlocksView code={route.code} />;
      case "manageSetup":
        return (
          <SetupView
            code={route.code}
            me={me}
            nav={nav}
            onOpened={() => {
              setMe(
                (m) =>
                  m && {
                    ...m,
                    shops: m.shops.map((s) => (s.code === route.code ? { ...s, status: "open" } : s)),
                  },
              );
              setShops((s) => {
                const next = { ...s };
                delete next[route.code];
                return next;
              });
            }}
          />
        );
      case "manageSetupLink":
        return (
          <SetupLinkView
            code={route.code}
            me={me}
            onContinue={route.setup ? () => goSetupNext(route.code, "link") : undefined}
            onChanged={(newCode) => {
              // Every open page holds the old code: start again from the checklist with the new one.
              setMe(
                (m) =>
                  m && {
                    ...m,
                    shops: m.shops.map((s) => (s.code === route.code ? { ...s, code: newCode } : s)),
                  },
              );
              nav.backTo({ name: "manageSetup", code: newCode });
              // From the checklist: on to the next step, with the new code.
              if (route.setup) void goSetupNext(newCode, "link", "go");
            }}
          />
        );
      case "manageContact":
        return (
          <ContactView
            code={route.code}
            onContinue={route.setup ? () => goSetupNext(route.code, "contact") : undefined}
            onSaved={() =>
              setShops((s) => {
                const next = { ...s };
                delete next[route.code];
                return next;
              })
            }
          />
        );
      case "managePause":
        return (
          <PauseView
            code={route.code}
            me={me}
            nav={nav}
            onChanged={(status) => {
              setMe(
                (m) =>
                  m && { ...m, shops: m.shops.map((s) => (s.code === route.code ? { ...s, status } : s)) },
              );
              // Buyers' view of the shop is loaded again next time.
              setShops((s) => {
                const next = { ...s };
                delete next[route.code];
                return next;
              });
            }}
          />
        );
      case "managePolicies":
        return <PoliciesView code={route.code} />;
      case "manageShare":
        return <ShareKitView code={route.code} me={me} />;
      case "manageBilling":
        return <ManageBillingView code={route.code} nav={nav} />;
      case "managePay":
        return <ManagePayView code={route.code} nav={nav} />;
      case "marketThings":
        return <ThingsView q={route.q} nav={nav} />;
      case "marketThing":
        return <ThingView id={route.id} nav={nav} />;
      case "marketSell":
        return <SellOneView me={me} setMe={setMe} nav={nav} />;
      case "marketSellId":
        return <SellIdView nav={nav} />;
      case "marketSellForm":
        return <ThingFormView id={route.id} me={me} onAllowed={allowBot} nav={nav} />;
      case "marketSellOne":
        return <MyThingView id={route.id} nav={nav} />;
      case "marketQuestions":
        return <MyQuestionsView nav={nav} />;
      case "marketAsk":
        return <AskView about={route.about} me={me} onAllowed={allowBot} nav={nav} />;
      case "marketQuestion":
      case "manageQuestion":
        return <QuestionView id={route.id} me={me} onAllowed={allowBot} nav={nav} />;
      case "marketReport":
        return (
          <ReportView
            path={route.thing ? `/things/${route.thing}/report` : `/questions/${route.talk}/report`}
            title={route.title}
          />
        );
      case "itemReviews":
        return <ItemReviewsView code={route.code} id={route.id} shopName={shopPage?.shop.name ?? ""} />;
      case "problem":
        return <ProblemView code={route.code} id={route.id} />;
      case "manageQuestions":
        return <ShopQuestionsView code={route.code} nav={nav} />;
      case "manageProblems":
        return (
          <ShopProblemsView
            code={route.code}
            canAnswer={["owner", "manager"].includes(me.shops.find((s) => s.code === route.code)?.role ?? "")}
            nav={nav}
          />
        );
      case "adminThings":
        return <AdminThingsView me={me} nav={nav} />;
      case "adminThing":
        return <AdminThingView id={route.id} nav={nav} />;
      case "adminIds":
        return <AdminIdsView nav={nav} />;
      case "adminId":
        return <AdminIdView id={route.id} nav={nav} />;
      case "adminIdPhoto":
        return <AdminPaperView path={`/admin/ids/${route.id}/photo`} title={ts().idPhoto} />;
      case "adminProblems":
        return <AdminProblemsView nav={nav} />;
      case "adminProblem":
        return <AdminProblemView id={route.id} nav={nav} />;
    }
  };

  // The three-line menu sits in the top bar of every page; the menu opens for the part you're in.
  const menuArea: MenuArea = route.name.startsWith("admin")
    ? "admin"
    : route.name.startsWith("manage") && route.name !== "managePick"
      ? "owner"
      : [
            "shop",
            "search",
            "cart",
            "orders",
            "product",
            "order",
            "reviews",
            "rate",
            "report",
            "shopList",
            "shopAbout",
            "itemReviews",
            "problem",
          ].includes(route.name)
        ? "buyer"
        : route.name.startsWith("market") ||
            route.name.startsWith("alert") ||
            route.name.startsWith("myEarnings") ||
            route.name === "following" ||
            route.name === "saved" ||
            route.name === "photoSearch" ||
            route.name === "findFilters"
          ? "market"
          : "home";
  // A search button on every buyer page that has no field of its own. From an item someone found
  // in Yene Store it looks in every shop; in a shop, in that shop.
  const searchFrom: Route | null = [
    "marketShops",
    "marketOrders",
    "marketCart",
    "saved",
    "marketCategories",
    "alerts",
    "alert",
    "following",
    "forYou",
    "auctions",
    "auction",
    "myBids",
    "myDeposit",
    "group",
    "marketDeals",
    "marketWholesale",
    "marketQuestions",
    "myEarnings",
  ].includes(route.name)
    ? { name: "marketSearch" }
    : route.name === "product" && route.from === "market"
      ? { name: "marketSearch" }
      : "code" in route &&
          route.code &&
          ["product", "shopList", "shopAbout", "reviews", "cart", "orders", "order", "requests"].includes(
            route.name,
          )
        ? { name: "search", code: route.code }
        : null;
  // The menu and its own pages (Settings, Language) have no menu button of their own.
  const showMenu =
    route.name !== "menu" &&
    route.name !== "settings" &&
    route.name !== "appearance" &&
    route.name !== "language" &&
    route.name !== "deleted";

  if (pc) {
    const own = ["manageMoney", "manageProducts", "managePage"].includes(route.name);
    const shopCode = code ?? shopAtStart(me)?.code ?? "";
    const out = () => {
      void api("/computers/this", { method: "DELETE" }).catch(() => {});
      forgetComputer();
      setSignedOut(true);
      setState("signin");
    };
    return (
      <>
        <OfflineBar />
        <DeskFrame
          me={me}
          code={shopCode}
          stack={stack}
          nav={nav}
          ask={askShop(shopCode)}
          onShop={(c) => {
            rememberShop(c);
            const shop = me.shops.find((s) => s.code === c)!;
            nav.backTo(routeAt("/manage", shop));
          }}
          onOut={() => (leaveBlocked() ? setLeaving(() => () => (allowLeave(), out())) : out())}
        >
          <div key={`${stack.length}:${JSON.stringify(route)}`} className="page">
            {own ? (
              <ErrorBoundary page={route.name}>{page()}</ErrorBoundary>
            ) : (
              <TopBar onBack={stack.length > 1 ? nav.back : undefined}>
                <ErrorBoundary page={route.name}>{page()}</ErrorBoundary>
              </TopBar>
            )}
          </div>
        </DeskFrame>
        {leaving && (
          <LeaveSheet onStay={() => setLeaving(null)} onLeave={() => (setLeaving(null), leaving())} />
        )}
      </>
    );
  }

  return (
    <CartCount value={allInCarts}>
      <OfflineBar />
      <div key={`${stack.length}:${JSON.stringify(route)}`} className={`page ${motion}`}>
        <TopBar
          onMenu={
            showMenu
              ? () => nav.go({ name: "menu", area: menuArea, code: "code" in route ? route.code : undefined })
              : undefined
          }
          onSearch={searchFrom ? () => nav.go(searchFrom) : undefined}
        >
          {route.name === "menu" && <PageTitle text={t().menuTitle} />}
          <ErrorBoundary page={route.name}>{page()}</ErrorBoundary>
        </TopBar>
      </div>
      {leaving && (
        <LeaveSheet onStay={() => setLeaving(null)} onLeave={() => (setLeaving(null), leaving())} />
      )}
    </CartCount>
  );
}

/** "Leave without saving?" over a form with unsaved changes. */
function LeaveSheet({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  const w = t();
  return (
    <div className="sheet-bg" onClick={onStay}>
      <div
        className="sheet leave-sheet"
        role="dialog"
        aria-label={w.leaveTitle}
        onClick={(e) => e.stopPropagation()}
      >
        <h2>
          {w.leaveTitle}
          <small>{w.leaveNote}</small>
        </h2>
        <div className="leave-acts">
          <button className="pill blue" onClick={onStay}>
            {w.keepEditing}
          </button>
          <button className="pill grey red-text" onClick={onLeave}>
            {w.leaveAnyway}
          </button>
        </div>
      </div>
    </div>
  );
}

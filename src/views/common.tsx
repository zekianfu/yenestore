import { YeneMark } from "../components/YeneMark";
import { letters } from "../lib/letters";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon, ProductArt } from "../components/Icon";
import type { OrderItem } from "../lib/api";
import { t } from "../lib/i18n";
import { td } from "../lib/i18n-desk";
import { tm } from "../lib/i18n-money";
import { etb } from "../lib/money";
import { haptic } from "../lib/telegram";

export function Center({
  title,
  text,
  action,
  ring,
  brand,
}: {
  title: string;
  text?: string;
  action?: { label: string; onClick: () => void };
  /** A round mark above the title, as on the "Application sent" page. */
  ring?: { icon: string; tone: "green" | "grey" };
  /** The Yene Store logo above the title, for the pages shown before the top bar exists. */
  brand?: boolean;
}) {
  return (
    <div className="app">
      <div className="center">
        <div>
          {brand && (
            <div className="brand-xl">
              <YeneMark size={64} />
            </div>
          )}
          {ring && (
            <div className={`ring solid ${ring.tone}`}>
              <Icon name={ring.icon} size={32} stroke={2.4} />
            </div>
          )}
          <h1>{title}</h1>
          {text && <p>{text}</p>}
          {action && (
            <button
              className="pill grey"
              style={{ marginTop: 20, padding: "0 24px" }}
              onClick={action.onClick}
            >
              {action.label}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export type BuyerTab = "shop" | "search" | "cart" | "orders" | "requests";

/** The buyer's tab bar (picture 1): Shop, Search, Cart, Orders. */
export function TabBar({
  active,
  cartCount,
  onPick,
  onExplore,
  ask = false,
}: {
  active: BuyerTab;
  cartCount: number;
  /** An "ask the seller" shop (cars, rentals, houses): Requests instead of Cart and Orders. */
  ask?: boolean;
  onPick: (tab: BuyerTab) => void;
  /** Explore: the Yene Store home with all shops. Absent when this shop's plan hides other shops. */
  onExplore?: () => void;
}) {
  const w = t();
  const tabs: Array<{ id: BuyerTab; label: string; icon: string }> = [
    { id: "shop", label: w.shop, icon: "bag" },
    { id: "search", label: w.search, icon: "search" },
    ...(ask
      ? [{ id: "requests" as const, label: w.requestsTab, icon: "chat" }]
      : [
          { id: "cart" as const, label: w.cart, icon: "cart" },
          { id: "orders" as const, label: w.orders, icon: "doc" },
        ]),
  ];
  const one = (tab: (typeof tabs)[number]) => (
    <button
      key={tab.id}
      className={tab.id === active ? "on" : ""}
      onClick={() => tab.id !== active && onPick(tab.id)}
    >
      <Icon name={tab.icon} size={25} />
      {tab.label}
      {tab.id === "cart" && cartCount > 0 && <i className="badge">{cartCount}</i>}
    </button>
  );
  // Shop · Search · Explore · Cart · Orders: Explore sits in the middle.
  return (
    <nav className="tab">
      {tabs.slice(0, 2).map(one)}
      {onExplore && (
        <button onClick={onExplore}>
          <Icon name="globe" size={25} />
          {w.explore}
        </button>
      )}
      {tabs.slice(2).map(one)}
    </nav>
  );
}

/** The grey › at the end of a row that opens another page. */
export function Chev() {
  return (
    <span className="chev" aria-hidden>
      <Icon name="chev" size={16} />
    </span>
  );
}

export function Notice({ text, error }: { text: string; error?: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  // The button that failed is often at the bottom of a long page and the notice at the top:
  // bring an error into view, so the tap doesn't look as if it did nothing.
  useEffect(() => {
    if (error) el.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [error, text]);
  return (
    <div ref={el} role={error ? "alert" : "status"} className={`notice${error ? " err" : ""}`}>
      {text}
    </div>
  );
}

/** Under a reason box: how many letters are still needed, so a pale button isn't a mystery. */
export function NeedLetters({ text, min }: { text: string; min: number }) {
  const w = t();
  if (letters(text) >= min) return null;
  return <p className="need-l">{w.needLetters(min)}</p>;
}

export function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  useEffect(() => {
    const id = setTimeout(onDone, 1800);
    return () => clearTimeout(id);
  }, [onDone]);
  return <div className="toast">{text}</div>;
}

export function Loading() {
  return (
    <div style={{ padding: 16, display: "grid", gap: 12 }}>
      <div className="skel" style={{ height: 44, width: "60%" }} />
      <div className="skel" style={{ height: 40 }} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div className="skel" style={{ aspectRatio: "1" }} />
        <div className="skel" style={{ aspectRatio: "1" }} />
      </div>
    </div>
  );
}

export function Failed({ text, retry }: { text: string; retry: () => void }) {
  return <Center title={text} action={{ label: t().tryAgain, onClick: retry }} />;
}

/** The owner's tabs (design of 1 Jan 2027). Search is a button on Orders and Products. */
export type ManageTab = "home" | "orders" | "products" | "money" | "shop";

/** Where a page's title and its one button go: the top bar of the page it sits on. */
const BarSlots = createContext<{ title: HTMLElement | null; right: HTMLElement | null }>({
  title: null,
  right: null,
});

/**
 * The bar at the top of every page, as on an iPhone: the three-line menu button on the left, the
 * page's title in the middle, and room for one button on the right. Pages fill it with PageTitle.
 * A thin line shows under it once the page has scrolled.
 */
export function TopBar({
  onMenu,
  onBack,
  onSearch,
  children,
}: {
  onMenu?: () => void;
  /** On a computer, where Telegram has no Back button of its own. */
  onBack?: () => void;
  /** Buyers' pages without a search field of their own. */
  onSearch?: () => void;
  children: ReactNode;
}) {
  const w = t();
  const [title, setTitle] = useState<HTMLElement | null>(null);
  const [right, setRight] = useState<HTMLElement | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const mark = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = mark.current;
    if (!el) return;
    const o = new IntersectionObserver(([e]) => setScrolled(e ? !e.isIntersecting : false));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const slots = useMemo(() => ({ title, right }), [title, right]);
  return (
    <>
      <div ref={mark} className="topmark" aria-hidden />
      <header className={`topbar${scrolled ? " scrolled" : ""}`}>
        <div className="tb-in">
          <div className="tb-l">
            {onBack && (
              <button className="menu-btn tb-back" aria-label={td().back} onClick={onBack}>
                <Icon name="chev" size={20} stroke={2} />
              </button>
            )}
            {onMenu && (
              <button
                className="menu-btn"
                aria-label={w.openMenu}
                onClick={() => {
                  haptic();
                  onMenu();
                }}
              >
                <Icon name="menu" size={20} stroke={2} />
              </button>
            )}
          </div>
          <h2 className="tb-t" ref={setTitle} />
          <div className="tb-r">
            <span className="tb-slot" ref={setRight} />
            {onSearch && <SearchButton onClick={onSearch} />}
            <YeneMark size={30} label="Yene Store" />
          </div>
        </div>
      </header>
      <BarSlots.Provider value={slots}>{children}</BarSlots.Provider>
    </>
  );
}

/** A page's title, shown in the middle of the top bar, with an optional button on its right. */
export function PageTitle({ text, right }: { text: string; right?: ReactNode }) {
  const slots = useContext(BarSlots);
  return (
    <>
      {slots.title && createPortal(<span>{text}</span>, slots.title)}
      {right && slots.right && createPortal(right, slots.right)}
    </>
  );
}

export function ManageTabBar({
  active,
  onPick,
  ask = false,
  money,
}: {
  active: ManageTab;
  onPick: (tab: ManageTab) => void;
  /** An "ask the seller" shop has Requests instead of Orders (kinds.png K5). */
  ask?: boolean;
  /** Staff sell and close the day, but don't see the shop's money. */
  money: boolean;
}) {
  const w = t();
  const m = tm();
  const tabs = [
    { id: "home" as const, label: m.homeTab, icon: "home" },
    { id: "orders" as const, label: ask ? w.requestsTab : w.orders, icon: ask ? "chat" : "list" },
    { id: "products" as const, label: w.products, icon: "box" },
    ...(money ? [{ id: "money" as const, label: m.moneyTab, icon: "cash" }] : []),
    { id: "shop" as const, label: w.shopTab, icon: "shop" },
  ];
  return (
    <nav className="tab">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          className={tab.id === active ? "on" : ""}
          onClick={() => tab.id !== active && onPick(tab.id)}
        >
          <Icon name={tab.icon} size={25} />
          {tab.label}
        </button>
      ))}
    </nav>
  );
}

/** Search, on the right of a page's top bar. */
export function SearchButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      className="menu-btn"
      aria-label={t().search}
      onClick={() => {
        haptic();
        onClick();
      }}
    >
      <Icon name="search" size={20} stroke={2} />
    </button>
  );
}

export type AdminTab = "dashboard" | "requests" | "search" | "shops";

/** The Yene Store admin's tabs: Dashboard, Requests (reviewers only), Search, Shops. */
export function AdminTabBar({
  active,
  showRequests,
  onPick,
}: {
  active: AdminTab;
  showRequests: boolean;
  onPick: (tab: AdminTab) => void;
}) {
  const w = t();
  const tabs = [
    { id: "dashboard" as const, label: w.dashboard, icon: "chart" },
    ...(showRequests ? [{ id: "requests" as const, label: w.requestsTab, icon: "doc" }] : []),
    { id: "search" as const, label: w.search, icon: "search" },
    { id: "shops" as const, label: w.shopsTab, icon: "shop" },
  ];
  return (
    <nav className="tab">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          className={tab.id === active ? "on" : ""}
          onClick={() => tab.id !== active && onPick(tab.id)}
        >
          <Icon name={tab.icon} size={25} />
          {tab.label}
        </button>
      ))}
    </nav>
  );
}

/** The small square photo of an ordered item, or the shop type's picture when it has none. */
export function ItemThumb({ src, type }: { src?: string | null; type?: string }) {
  return (
    <div className="ph thumb">
      <ProductArt src={src} type={type ?? "general"} size={26} />
    </div>
  );
}

/**
 * One ordered item on an order page: photo, name, choices and amount, as product lists show items.
 * For the shop, the number to pack stands on the right; for the buyer, what the line costs.
 */
export function OrderItemRow({ item, type, forShop }: { item: OrderItem; type?: string; forShop?: boolean }) {
  return (
    <div className="oi">
      <ItemThumb src={item.photo} type={type} />
      <div className="m">
        <div className="n">{item.productName}</div>
        {item.options.length > 0 && <div className="v">{item.options.join(" · ")}</div>}
        <div className="v">
          {forShop ? etb(item.lineTotalSantim) : `${item.qty} × ${etb(item.unitPriceSantim)}`}
        </div>
      </div>
      <em>{forShop ? `× ${item.qty}` : etb(item.lineTotalSantim)}</em>
    </div>
  );
}

/**
 * The page's main "add" action as a blue button floating over the bottom right, so it is always
 * seen (a grey button in the top bar read as switched off). Leaves room under the list for itself.
 */
export function Fab({
  label,
  onClick,
  aboveTabs = false,
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  aboveTabs?: boolean;
  disabled?: boolean;
}) {
  return (
    <>
      <div className="fab-space" aria-hidden="true" />
      <button
        className={aboveTabs ? "fab up" : "fab"}
        disabled={disabled}
        onClick={() => {
          haptic();
          onClick();
        }}
      >
        <Icon name="plus" size={20} stroke={2.6} />
        <span>{label}</span>
      </button>
    </>
  );
}

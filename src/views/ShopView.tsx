import { useRef, useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { api, type Me, type ProductCard, type ShopPage } from "../lib/api";
import { t } from "../lib/i18n";
import { tf } from "../lib/i18n-find";
import { tp } from "../lib/i18n-page";
import { etb } from "../lib/money";
import { shareCard } from "../lib/share";
import { initials } from "../lib/initials";
import { Failed, Loading, Notice, PageTitle } from "./common";
import { FollowGift, FollowPill } from "./FollowViews";
import { Card, FrontParts, TopLine } from "./FrontParts";
import { FindBox, ShopFindView } from "./FindViews";
import { useFollow } from "../lib/follow";
import { useSealsOn } from "../lib/seal";
import { Seal, SealSheet } from "./VerifyViews";
import { useLoad, when } from "../lib/load";
import { useRemembered } from "../lib/remember";

interface Props {
  code: string;
  page: ShopPage | undefined;
  loadShop: (code: string) => Promise<ShopPage>;
  nav: Nav;
  /** The owner looks at the page before publishing: lists come from the draft. */
  draft?: boolean;
}

/** 1.2K, 3.4M: numbers on the shop's profile, as TikTok shows them. */
const compactFmt = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
function compact(n: number) {
  return compactFmt.format(n);
}

/**
 * Shop home: the shop's profile laid out like TikTok's (round picture, name, three numbers,
 * Follow and Share), then search, categories and every product in a two-column grid, as the
 * Search tab shows them before anything is typed. "Good to know", the shop's details and Report are on "About this shop"
 * in the menu, so the page is only the shop and its products.
 */
export function ShopView({ code, page, loadShop, nav, draft }: Props) {
  const w = t();
  const shop = useLoad(() => (page ? Promise.resolve(page) : loadShop(code)), [code]);
  const follow = useFollow(code);
  const seals = useSealsOn();
  // A banner that leads to a category brings the product list into view.
  const listTop = useRef<HTMLDivElement>(null);
  const [sealOpen, setSealOpen] = useState(false);
  const [category, setCategory] = useCategory(code, "home", (page ?? shop.data)?.categories);

  const data = page ?? shop.data;
  if (shop.error && !data) return <Failed text={shop.error} retry={shop.reload} />;
  if (!data)
    return (
      <div className="app plain">
        <Loading />
      </div>
    );
  const s = data.shop;
  const place = [s.area, s.city].filter(Boolean).join(", ");
  // "Bole, Addis Ababa · delivers in Addis Ababa", or "· pickup only".
  const delivers = s.deliveryEnabled && data.zones.length > 0;
  const reach = delivers ? (s.city ? w.deliversIn(s.city) : null) : s.pickupEnabled ? w.pickupOnly : null;
  const open = (id: string) => nav.go({ name: "product", code, id });
  const front = data.front ?? [];
  const openPart = (part: string) => nav.go({ name: "shopList", code, part, ...(draft ? { draft } : {}) });

  return (
    <div className="app plain">
      <TopLine parts={front} />
      <>
        {/* Profile, as TikTok lays it out: big round picture, name, place, three numbers,
              then Follow and Share side by side, then the shop's own words. */}
        <header className="shop-head tt">
          <div className={`logo${s.logoUrl ? " pic" : ""}`}>
            {s.logoUrl ? <img src={s.logoUrl} alt="" /> : initials(s.name)}
          </div>
          <h1>
            {seals && s.verified ? (
              <>
                {s.name.includes(" ") ? `${s.name.slice(0, s.name.lastIndexOf(" "))} ` : ""}
                <span className="nowrap">
                  {s.name.slice(s.name.lastIndexOf(" ") + 1)}
                  <button
                    className="sealbtn"
                    aria-label={w.verifiedByYeneStore}
                    onClick={() => setSealOpen(true)}
                  >
                    <Seal size={20} />
                  </button>
                </span>
              </>
            ) : (
              s.name
            )}
          </h1>
          {(place || reach) && <div className="m">{[place, reach].filter(Boolean).join(" · ")}</div>}
          <div className="tt-stats">
            {follow.state && follow.on && (
              <div className="tt-stat">
                <b>{compact(follow.state.followers)}</b>
                <span>{w.statFollowers}</span>
              </div>
            )}
            <button className="tt-stat" onClick={() => nav.go({ name: "reviews", code })}>
              <b>
                {s.rating?.average != null ? (
                  <>
                    <span className="st">★</span> {s.rating.average.toFixed(1)}
                  </>
                ) : (
                  w.newShop
                )}
              </b>
              <span>{w.statRating}</span>
            </button>
            <button className="tt-stat" onClick={() => nav.go({ name: "reviews", code })}>
              <b>{compact(s.rating?.count ?? 0)}</b>
              <span>{w.reviewsWord}</span>
            </button>
          </div>
          {(follow.state?.canFollow || s.link) && (
            <div className="tt-acts">
              <FollowPill f={follow} shopName={s.name} />
              {s.link && (
                <button
                  className="sharebtn"
                  aria-label={w.share}
                  onClick={() =>
                    void shareCard({ kind: "shop", code: s.code }, s.link!, w.shareShopSay(s.name))
                  }
                >
                  <Icon name="share" size={19} />
                </button>
              )}
            </div>
          )}
        </header>
        {follow.error && <Notice text={follow.error} error />}
        <FollowGift f={follow} />
        {s.welcomeText && <p className="shop-welcome">{s.welcomeText}</p>}
      </>
      {s.status === "paused" && (
        <div className="notice" style={{ marginTop: 12 }}>
          {s.pausedUntil ? w.closedUntil(when(s.pausedUntil)) : w.closed}
        </div>
      )}

      <FrontParts
        parts={front}
        type={s.type}
        onProduct={open}
        onPart={openPart}
        onOpens={(to) => {
          if (to.to === "product") return open(to.id);
          if (to.to === "part") return openPart(to.id);
          setCategory(to.id);
          listTop.current?.scrollIntoView({ behavior: "smooth" });
        }}
      />
      <div ref={listTop} className="front-top" />
      {front.some((p) => p.kind !== "line") && <h2 className="front-all">{tp().allProducts}</h2>}

      <FindBox text={tf().inShop(s.name)} onOpen={() => nav.go({ name: "search", code })} />
      <ShopItems code={code} data={data} category={category} onCategory={setCategory} onOpen={open} />

      {sealOpen && <SealSheet onClose={() => setSealOpen(false)} />}
    </div>
  );
}

/** The chosen category stays when it opens a product and comes back. */
function useCategory(code: string, where: "home" | "search", cats: ShopPage["categories"] | undefined) {
  const [chosen, setCategory] = useRemembered<number | null>(`shop:${code}:${where}:category`, null);
  // A remembered category counts only while the shop still shows the category chips with it (it
  // may have been deleted, or the shop is down to one category, with no "All" chip to clear it).
  const category =
    chosen === null || !cats ? chosen : cats.length > 1 && cats.some((c) => c.id === chosen) ? chosen : null;
  return [category, setCategory] as const;
}

/** The shop's categories, and its items in a two-column grid. */
function ShopItems({
  code,
  data,
  category,
  onCategory,
  onOpen,
}: {
  code: string;
  data: ShopPage;
  category: number | null;
  onCategory: (id: number | null) => void;
  onOpen: (id: string) => void;
}) {
  const w = t();
  const list = useLoad(() => {
    const params = new URLSearchParams();
    if (category) params.set("category", String(category));
    return api<{ items: ProductCard[]; nextAfter: number | null }>(`/shops/${code}/products?${params}`);
  }, [code, category]);
  // Further pages of the grid ("Show more"), kept only for the first page they were loaded under.
  type Page = { items: ProductCard[]; nextAfter: number | null };
  const [extra, setExtra] = useState<{ base: Page | null; items: ProductCard[]; next: number | null }>({
    base: null,
    items: [],
    next: null,
  });
  const [loadingMore, setLoadingMore] = useState(false);
  // The list a failed "Show more" belongs to: another category or search starts clean.
  const [failedFor, setFailedFor] = useState<Page | null>(null);
  const fresh = list.data !== null && extra.base === list.data;
  const moreItems = fresh ? extra.items : [];
  const next = fresh ? extra.next : (list.data?.nextAfter ?? null);
  async function loadMore() {
    const base = list.data;
    if (!base || next === null) return;
    setLoadingMore(true);
    setFailedFor(null);
    try {
      const params = new URLSearchParams({ after: String(next) });
      if (category) params.set("category", String(category));
      const page = await api<Page>(`/shops/${code}/products?${params}`);
      setExtra((e) => ({
        base,
        items: [...(e.base === base ? e.items : []), ...page.items],
        next: page.nextAfter,
      }));
    } catch {
      // The button stays and says so, so they can try again.
      setFailedFor(base);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <>
      {data.categories.length > 1 && (
        <div className="chips">
          <button className={`chip${category === null ? " s" : ""}`} onClick={() => onCategory(null)}>
            {w.all}
          </button>
          {data.categories.map((c) => (
            <button
              key={c.id}
              className={`chip${category === c.id ? " s" : ""}`}
              onClick={() => onCategory(c.id)}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      {list.error ? (
        <Failed text={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading />
      ) : list.data.items.length === 0 ? (
        <p className="empty">{w.noProducts}</p>
      ) : (
        <>
          <div className="grid">
            {[...list.data.items, ...moreItems].map((p) => (
              <Card key={p.publicId} p={p} type={data.shop.type} onOpen={() => onOpen(p.publicId)} />
            ))}
          </div>
          {next !== null && (
            <div style={{ padding: "0 16px 18px" }}>
              <button className="pill grey" disabled={loadingMore} onClick={() => void loadMore()}>
                {loadingMore
                  ? w.loading
                  : failedFor !== null && failedFor === list.data
                    ? w.loadMoreFailed
                    : w.showMore}
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}

/** The Search tab: the shop's items, and what is typed looked for here or in every shop. */
export function ShopSearchView({
  code,
  page,
  loadShop,
  look,
  all,
  me,
  nav,
}: Pick<Props, "code" | "page" | "loadShop" | "nav"> & { look?: string; all?: boolean; me: Me }) {
  const shop = useLoad(() => (page ? Promise.resolve(page) : loadShop(code)), [code]);
  const data = page ?? shop.data;
  const [category, setCategory] = useCategory(code, "search", data?.categories);
  if (shop.error && !data) return <Failed text={shop.error} retry={shop.reload} />;
  if (!data)
    return (
      <div className="app plain">
        <Loading />
      </div>
    );
  return (
    <ShopFindView
      code={code}
      shopName={data.shop.name}
      look={look}
      all={all}
      canAll={data.shop.otherShops === true}
      me={me}
      nav={nav}
      idle={
        <ShopItems
          code={code}
          data={data}
          category={category}
          onCategory={setCategory}
          onOpen={(id) => nav.go({ name: "product", code, id })}
        />
      }
    />
  );
}

/** "About this shop" (from the menu): how to pay and get it, the shop's details, and Report. */
export function ShopAboutView({
  code,
  page,
  loadShop,
  onReport,
}: {
  code: string;
  page: ShopPage | undefined;
  loadShop: (code: string) => Promise<ShopPage>;
  onReport?: () => void;
}) {
  const w = t();
  const shop = useLoad(() => (page ? Promise.resolve(page) : loadShop(code)), [code]);
  const data = page ?? shop.data;
  if (shop.error && !data) return <Failed text={shop.error} retry={shop.reload} />;
  if (!data) return <Loading />;
  return (
    <div className="app">
      <PageTitle text={w.aboutShop} />
      <GoodToKnow data={data} />
      {onReport && (
        <p className="lead" style={{ textAlign: "center" }}>
          <button className="linkb grey" onClick={onReport}>
            {w.reportShop}
          </button>
        </p>
      )}
    </div>
  );
}

/** "Good to know" and the shop's own details: one line each, the short value on the right. */
function GoodToKnow({ data }: { data: ShopPage }) {
  const w = t();
  const s = data.shop;
  return (
    <>
      <div className="gl">{w.goodToKnow}</div>
      <div className="g">
        <div className="it kv">
          <div className="tile" style={{ background: "#34c759" }}>
            <Icon name="cash" size={18} />
          </div>
          <span>{w.cashOnDelivery}</span>
          <em>{w.payAtDoor}</em>
        </div>
        {s.deliveryEnabled && data.zones.length > 0 && (
          <div className="it kv">
            <div className="tile" style={{ background: "#2a78c0" }}>
              <Icon name="truck" size={18} />
            </div>
            <span>{w.delivery}</span>
            <em>{s.deliveryTimeText ?? w.deliveryNote(data.zones.length)}</em>
          </div>
        )}
        {s.deliveryEnabled && data.zones.length > 0 && s.freeDeliveryAboveSantim !== null && (
          <div className="it kv">
            <div className="tile" style={{ background: "#34c759" }}>
              <Icon name="truck" size={18} />
            </div>
            <span>{w.freeDelivery}</span>
            <em>{w.freeFrom(etb(s.freeDeliveryAboveSantim))}</em>
          </div>
        )}
        {s.pickupEnabled && (
          <div className="it kv">
            <div className="tile" style={{ background: "#ff9500" }}>
              <Icon name="pin" size={18} />
            </div>
            <span>{w.pickup}</span>
            <em>{s.pickupHours ?? w.pickupNote}</em>
          </div>
        )}
      </div>

      {(s.phone || s.hoursText || s.policyText) && (
        <>
          <div className="gl">{w.shopInfo}</div>
          <div className="g">
            {s.phone && (
              <a className="it" href={`tel:${s.phone}`}>
                <div className="tile" style={{ background: "#34c759" }}>
                  <Icon name="phone" size={18} />
                </div>
                <span>{w.callShop}</span>
                <em>{`0${s.phone.slice(4, 7)} ${s.phone.slice(7, 10)} ${s.phone.slice(10)}`}</em>
              </a>
            )}
            {s.hoursText && (
              <div className="it kv">
                <div className="tile" style={{ background: "#ff9500" }}>
                  <Icon name="clock" size={18} />
                </div>
                <span>{w.hours}</span>
                <em>{s.hoursText}</em>
              </div>
            )}
            {s.policyText && (
              <div className="it policy">
                <div className="tile" style={{ background: "#8e8e93" }}>
                  <Icon name="doc" size={18} />
                </div>
                <div>
                  <span>{w.returnsWarranty}</span>
                  <p>{s.policyText}</p>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}

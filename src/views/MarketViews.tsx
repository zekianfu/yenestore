import { useEffect, useState, type ReactNode } from "react";
import { kindName, useKinds, type ShopKind } from "../lib/kinds";
import { useSealsOn } from "../lib/seal";
import { Seal } from "./VerifyViews";
import type { Nav } from "../App";
import { Icon, ProductArt } from "../components/Icon";
import { CardPrice, RowPrice, SaleTag } from "../components/Price";
import {
  api,
  ApiError,
  type AdBanner,
  type BuyerOrder,
  type ForYouList,
  type MarketItem,
  type MarketOrder,
  type MarketShop,
  type Me,
  type Review,
  type ReviewPage,
} from "../lib/api";
import { t } from "../lib/i18n";
import { initials } from "../lib/initials";
import { useLoad, when } from "../lib/load";
import { etb } from "../lib/money";
import { haptic, hapticNotify } from "../lib/telegram";
import { HomeView } from "./ApplyView";
import { AdBanners, AdTag, type BannerTiming } from "./AdViews";
import { tapAd } from "../lib/ads";
import { Chev, Failed, ItemThumb, Loading, Notice, PageTitle, NeedLetters } from "./common";
import { letters } from "../lib/letters";
import { useRemembered } from "../lib/remember";
import { ForYouRow } from "./ForYouViews";
import { ts } from "../lib/i18n-sell";
import { uploadTo } from "../lib/photo";
import { PhotoPicks, PhotoStrip, type Picked } from "./PhotoParts";
import { PeopleLinks, PeopleSearchLink } from "./ThingViews";

/**
 * The Yene Store marketplace and reviews, as design-renders-2026-12-25/marketplace.png shows them:
 * home (screen 1), search every shop (2), all shops (3), similar items (5), reviews (6), rate an
 * order (7) and the owner's reviews (8). Only open shops and active products ever show.
 */

/** A shop's round picture: its logo, or its initials on a soft shade of its own colour. */
function ShopCircle({
  shop,
  size,
}: {
  shop: Pick<MarketShop, "name" | "logoUrl" | "accentColor">;
  size: number;
}) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.38) };
  return shop.logoUrl ? (
    <img className="lg pic" src={shop.logoUrl} alt="" style={style} />
  ) : (
    <div
      className="lg"
      style={{ ...style, background: `linear-gradient(${shop.accentColor}cc, ${shop.accentColor})` }}
    >
      {initials(shop.name)}
    </div>
  );
}

/** "● Bole Mobile · ★ 4.8": the shop an item comes from, under the item. */
export function ShopLine({ shop }: { shop: MarketShop }) {
  const seals = useSealsOn();
  return (
    <div className="shopl">
      <i style={{ background: shop.accentColor }} />
      <span>{shop.name}</span>
      {seals && shop.verified && <Seal size={12} />}
      {shop.rating.average !== null && (
        <>
          {" · "}
          <span className="star">★</span> {shop.rating.average.toFixed(1)}
        </>
      )}
    </div>
  );
}

/** Five stars, the given number filled. */
export function Stars({ n }: { n: number }) {
  return (
    <span className="st" aria-label={`${n} / 5`}>
      {"★".repeat(n)}
      <span className="off">{"★".repeat(5 - n)}</span>
    </span>
  );
}

/** One listing: picture, name, grey line, price, then the shop it comes from. */
export function ItemCard({ p, nav, plain }: { p: MarketItem; nav: Nav; plain?: boolean }) {
  const w = t();
  return (
    <button
      className="card"
      onClick={() => {
        tapAd(p.ad);
        nav.go({ name: "product", code: p.shop.code, id: p.publicId, from: "market" });
      }}
    >
      <div className="ph">
        <ProductArt src={p.photo} type={p.shop.type} />
        {p.inStock ? <SaleTag pct={p.salePct} /> : <span className="cap2 no soldout">{w.soldOut}</span>}
      </div>
      <div className="ct">
        {p.name}
        {p.ad ? <AdTag /> : null}
      </div>
      {p.meta && <div className="cm">{p.meta}</div>}
      <CardPrice p={p} className={`pr${plain ? " plain" : ""}`} />
      <ShopLine shop={p.shop} />
    </button>
  );
}

/** "Phones · Bole · ★ 4.8 (23)", or "· New" before the first review. */
function shopFacts(s: MarketShop, kinds: ShopKind[] | null) {
  const w = t();
  return [kindName(s.type, kinds), s.area ?? s.city, s.rating.average !== null ? null : w.newShop]
    .filter(Boolean)
    .join(" · ");
}

/** One shop in a list (screen 3): circle, name, its facts and stars, an arrow. */
function ShopRow({ s, nav }: { s: MarketShop; nav: Nav }) {
  const kinds = useKinds();
  const seals = useSealsOn();
  return (
    <button className="sl" onClick={() => nav.go({ name: "shop", code: s.code })}>
      <ShopCircle shop={s} size={54} />
      <div className="m">
        <div className="n">
          {s.name}
          {seals && s.verified && <Seal size={15} />}
        </div>
        <div className="v">
          {shopFacts(s, kinds)}
          {s.rating.average !== null && (
            <>
              {" · "}
              <span className="star">★</span> {s.rating.average.toFixed(1)} ({s.rating.count})
            </>
          )}
        </div>
      </div>
      <Chev />
    </button>
  );
}

function TypeChips({ type, onPick }: { type: string | null; onPick: (t: string | null) => void }) {
  const w = t();
  const kinds = useKinds();
  return (
    <div className="chips">
      <button className={`chip${type === null ? " s" : ""}`} onClick={() => onPick(null)}>
        {w.all}
      </button>
      {(kinds ?? []).map((k) => (
        <button key={k.key} className={`chip${type === k.key ? " s" : ""}`} onClick={() => onPick(k.key)}>
          {kindName(k.key, kinds)}
        </button>
      ))}
    </div>
  );
}

/** The marketplace's own tabs: Home, Search, Shops, Orders. */
export type MarketTab = "market" | "marketSearch" | "marketShops" | "marketOrders";
export function MarketTabBar({ active, nav }: { active: MarketTab; nav: Nav }) {
  const w = t();
  const tabs = [
    { id: "market" as const, label: w.homeTab, icon: "home" },
    { id: "marketSearch" as const, label: w.search, icon: "search" },
    { id: "marketShops" as const, label: w.shopsTab, icon: "shop" },
    { id: "marketOrders" as const, label: w.orders, icon: "doc" },
  ];
  return (
    <nav className="tab">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          className={tab.id === active ? "on" : ""}
          onClick={() => tab.id !== active && nav.replace({ name: tab.id })}
        >
          <Icon name={tab.icon} size={25} />
          {tab.label}
        </button>
      ))}
    </nav>
  );
}

type Home =
  | { off: true }
  | {
      off: false;
      topShops: MarketShop[];
      newItems: MarketItem[];
      banners?: AdBanner[];
      bannerTiming?: BannerTiming;
      forYou?: ForYouList | null;
    };

/** Screen 1. With the marketplace switched off, the old welcome page shows instead. */
export function MarketHomeView({ me, nav }: { me: Me; nav: Nav }) {
  const w = t();
  const seals = useSealsOn();
  const [type, setType] = useState<string | null>(null);
  const home = useLoad<Home>(
    () =>
      api<{
        topShops: MarketShop[];
        newItems: MarketItem[];
        banners?: AdBanner[];
        bannerTiming?: BannerTiming;
        forYou?: ForYouList | null;
      }>(`/market${type ? `?type=${type}` : ""}`).then(
        (d) => ({ off: false as const, ...d }),
        (e: unknown) => {
          if (e instanceof ApiError && e.code === "feature_off") return { off: true as const };
          throw e;
        },
      ),
    [type],
  );
  if (home.data?.off) return <HomeView nav={nav} isAdmin={me.isAdmin} />;
  if (home.error && !home.data)
    return (
      <>
        <Failed text={home.error} retry={home.reload} />
        <MarketTabBar active="market" nav={nav} />
      </>
    );
  const d = home.data;
  return (
    <div className="app plain">
      <PageTitle text={w.yeneStore} />
      <button className="search" onClick={() => nav.replace({ name: "marketSearch" })}>
        <Icon name="search" size={18} />
        <span className="ph-text">{w.searchAllShops}</span>
      </button>
      {d?.banners && <AdBanners banners={d.banners} timing={d.bannerTiming} nav={nav} />}
      <TypeChips type={type} onPick={setType} />
      {!d ? (
        <Loading />
      ) : (
        <>
          {d.forYou && <ForYouRow key={type ?? "all"} list={d.forYou} nav={nav} />}
          <div className="sh">
            <b>{w.marketTopShops}</b>
            <button onClick={() => nav.replace({ name: "marketShops" })}>{w.allShops}</button>
          </div>
          {d.topShops.length === 0 ? (
            <p className="empty">{w.noShopsYet}</p>
          ) : (
            <div className="circles">
              {d.topShops.map((s) => (
                <button key={s.code} className="s1" onClick={() => nav.go({ name: "shop", code: s.code })}>
                  <ShopCircle shop={s} size={64} />
                  <div className="nm">
                    {s.name}
                    {seals && s.verified && <Seal size={12} />}
                  </div>
                  <div className="rt">
                    {s.rating.average !== null ? (
                      <>
                        <span className="star">★</span> {s.rating.average.toFixed(1)}
                      </>
                    ) : (
                      w.newShop
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
          <PeopleLinks nav={nav} />
          <div className="sh">
            <b>{w.newListings}</b>
            <button onClick={() => nav.replace({ name: "marketSearch" })}>{w.seeAll}</button>
          </div>
          {d.newItems.length === 0 ? (
            <p className="empty">{w.noListingsYet}</p>
          ) : (
            <div className="grid">
              {d.newItems.map((p) => (
                <ItemCard key={`${p.shop.code}/${p.publicId}`} p={p} nav={nav} />
              ))}
            </div>
          )}
        </>
      )}
      <MarketTabBar active="market" nav={nav} />
    </div>
  );
}

/** Screen 2: one search across every open shop, products or shops. */
export function MarketSearchView({ nav }: { nav: Nav }) {
  const w = t();
  const [q, setQ] = useRemembered("market:search:q", "");
  const [debounced, setDebounced] = useState(() => q.trim());
  const [tab, setTab] = useRemembered<"items" | "shops">("market:search:tab", "items");
  useEffect(() => {
    const id = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(id);
  }, [q]);
  const found = useLoad(
    () =>
      debounced
        ? api<{ items: MarketItem[]; shops: MarketShop[] }>(
            `/market/search?q=${encodeURIComponent(debounced)}`,
          )
        : Promise.resolve({ items: [], shops: [] }),
    [debounced],
  );
  const d = found.data;
  return (
    <div className="app plain">
      <PageTitle text={w.search} />
      <label className="search">
        <Icon name="search" size={18} />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={w.searchAllShops}
          enterKeyHint="search"
          autoFocus
          maxLength={60}
        />
      </label>
      <div className="seg" style={{ margin: "0 16px 14px" }}>
        <button className={tab === "items" ? "s" : ""} onClick={() => setTab("items")}>
          {w.productsWord}
        </button>
        <button className={tab === "shops" ? "s" : ""} onClick={() => setTab("shops")}>
          {w.shopsWord}
        </button>
      </div>
      {found.error ? (
        <Failed text={found.error} retry={found.reload} />
      ) : !d ? (
        <Loading />
      ) : !debounced ? null : tab === "items" ? (
        d.items.length === 0 ? (
          <>
            <p className="empty">{w.noResults}</p>
            <PeopleSearchLink words={debounced} nav={nav} />
            <TellMeRow words={debounced} nav={nav} />
          </>
        ) : (
          <>
            <div className="g">
              {d.items.map((p) => (
                <button
                  key={`${p.shop.code}/${p.publicId}`}
                  className="ci"
                  onClick={() => {
                    tapAd(p.ad);
                    nav.go({ name: "product", code: p.shop.code, id: p.publicId, from: "market" });
                  }}
                >
                  <div className="ph">
                    <ProductArt src={p.photo} type={p.shop.type} size={34} />
                  </div>
                  <div className="m">
                    <div className="n">
                      {p.name}
                      {p.ad ? <AdTag /> : null}
                    </div>
                    {p.meta && <div className="v">{p.meta}</div>}
                    <ShopLine shop={p.shop} />
                  </div>
                  <RowPrice p={p} />
                </button>
              ))}
            </div>
            <p className="p1note">{w.noStarsNote}</p>
            <PeopleSearchLink words={debounced} nav={nav} />
            <TellMeRow words={debounced} nav={nav} />
          </>
        )
      ) : d.shops.length === 0 ? (
        <p className="empty">{w.noResults}</p>
      ) : (
        <div className="g">
          {d.shops.map((s) => (
            <ShopRow key={s.code} s={s} nav={nav} />
          ))}
        </div>
      )}
    </div>
  );
}

/** I1 (alerts.png): under a search, one row that saves it as an alert. */
function TellMeRow({ words, nav }: { words: string; nav: Nav }) {
  const w = t();
  return (
    <div className="g">
      <button
        className="it tall"
        onClick={() => {
          haptic();
          nav.go({ name: "alertEdit", label: words });
        }}
      >
        <div className="tile" style={{ background: "#ff9500" }}>
          <Icon name="bell" size={17} />
        </div>
        <span>
          {w.alertTellMe}
          <small className="sub">{w.alertTellMeNote(words)}</small>
        </span>
        <Chev />
      </button>
    </div>
  );
}

/** Screen 3: every open shop, top first, by type or name. */
export function MarketShopsView({ nav }: { nav: Nav }) {
  const w = t();
  const [type, setType] = useRemembered<string | null>("market:shops:type", null);
  const [q, setQ] = useRemembered("market:shops:q", "");
  const [debounced, setDebounced] = useState(() => q.trim());
  useEffect(() => {
    const id = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(id);
  }, [q]);
  const list = useLoad(() => {
    const params = new URLSearchParams();
    if (type) params.set("type", type);
    if (debounced) params.set("q", debounced);
    return api<{ shops: MarketShop[] }>(`/market/shops?${params}`);
  }, [type, debounced]);
  return (
    <div className="app">
      <PageTitle text={w.shopsTab} />
      <label className="search">
        <Icon name="search" size={18} />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={w.findAShop}
          enterKeyHint="search"
          maxLength={60}
        />
      </label>
      <TypeChips type={type} onPick={setType} />
      {list.error ? (
        <Failed text={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading />
      ) : list.data.shops.length === 0 ? (
        <p className="empty">{debounced ? w.noResults : w.noShopsYet}</p>
      ) : (
        <div className="g">
          {list.data.shops.map((s) => (
            <ShopRow key={s.code} s={s} nav={nav} />
          ))}
        </div>
      )}
    </div>
  );
}

const chip = (s: string) => (s === "delivered" ? "ok" : s === "cancelled" ? "no" : s === "new" ? "wa" : "ac");

/** The marketplace's Orders tab: the buyer's orders from every shop. */
export function MarketOrdersView({ nav }: { nav: Nav }) {
  const w = t();
  const list = useLoad(() => api<{ orders: MarketOrder[] }>("/market/orders"), []);
  if (list.error) return <Failed text={list.error} retry={list.reload} />;
  if (!list.data) return <Loading />;
  return (
    <div className="app">
      <PageTitle text={w.myOrders} />
      {list.data.orders.length === 0 ? (
        <p className="empty">{w.noOrders}</p>
      ) : (
        <div className="g">
          {list.data.orders.map((o) => (
            <button
              key={`${o.shop.code}/${o.publicId}`}
              className="or pic"
              onClick={() => nav.go({ name: "order", code: o.shop.code, id: o.publicId })}
            >
              <ItemThumb src={o.firstPhoto} type={o.shop.type} />
              <div className="m">
                <b>{o.firstItem ?? w.orderShort(o.number)}</b>
                <div className="v">
                  {[o.moreItems > 0 && w.moreItems(o.moreItems), o.shop.name, when(o.createdAt)]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
                <div className="ft">
                  <span>{etb(o.totalSantim)}</span>
                  <span className={`cp ${chip(o.status)}`}>{w.status[o.status]}</span>
                </div>
              </div>
              <Chev />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Screen 5: the same kind of item in other shops, at the bottom of a product page. */
export function SimilarRow({
  code,
  id,
  fromMarket,
  nav,
}: {
  code: string;
  id: string;
  fromMarket: boolean;
  nav: Nav;
}) {
  const w = t();
  const list = useLoad(
    () =>
      api<{ items: MarketItem[] }>(
        `/shops/${code}/products/${id}/similar${fromMarket ? "?from=market" : ""}`,
      ).catch(() => ({ items: [] as MarketItem[] })),
    [code, id, fromMarket],
  );
  const items = list.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <>
      <div className="sh">
        <b>{w.similarElsewhere}</b>
      </div>
      <div className="grid">
        {items.map((p) => (
          <ItemCard key={`${p.shop.code}/${p.publicId}`} p={p} nav={nav} plain />
        ))}
      </div>
    </>
  );
}

/** One review: stars, who and when (or the order), the words, and the shop's one reply. */
export function ReviewItem({
  r,
  shopName,
  owner,
  showOrder,
  children,
}: {
  r: Review;
  shopName: string;
  owner?: boolean;
  /** Staff pages: the order number instead of "2 days ago", and "Reply from <shop>". */
  showOrder?: boolean;
  children?: ReactNode;
}) {
  const w = t();
  return (
    <div className={`rv${r.hiddenAt ? " hid" : ""}`}>
      <div className="top">
        <Stars n={r.rating} />
        {r.name && (
          <span>
            {r.name} ·{" "}
            {(owner || showOrder) && r.orderNumber ? w.orderShort(r.orderNumber) : w.ago(r.createdAt)}
          </span>
        )}
      </div>
      {r.body && <p>{r.body}</p>}
      {r.photos && !r.hiddenAt && <PhotoStrip srcs={r.photos} small />}
      {r.reply && (
        <div className="rp">
          <b>{owner ? w.yourReply : w.replyFrom(shopName)}</b>
          {r.reply}
        </div>
      )}
      {children}
    </div>
  );
}

/** The average and how the stars spread (screen 6). */
function Average({ d }: { d: ReviewPage }) {
  const w = t();
  const most = Math.max(1, ...d.spread);
  return (
    <div className="avg">
      <div>
        <div className="n">{d.average?.toFixed(1) ?? "–"}</div>
        <div className="o">{w.outOf5(d.count)}</div>
      </div>
      <div className="spread">
        {d.spread.map((n, i) => (
          <div key={i}>
            {5 - i}
            <s>
              <u style={{ width: `${Math.round((n / most) * 100)}%` }} />
            </s>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Pages of reviews with "Show more". */
function useReviewPages(path: string) {
  const first = useLoad(() => api<ReviewPage>(path), [path]);
  const [more, setMore] = useState<{ base: ReviewPage | null; rows: Review[]; next: number | null }>({
    base: null,
    rows: [],
    next: null,
  });
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  // Changes made on this page (a reply, a hide), kept on top of the loaded rows so the pages
  // already opened with "Show more" stay where they are.
  const [patches, setPatches] = useState<Record<number, Partial<Review>>>({});
  const fresh = first.data !== null && more.base === first.data;
  const rows = [...(first.data?.reviews ?? []), ...(fresh ? more.rows : [])].map((r) => ({
    ...r,
    ...patches[r.id],
  }));
  const next = fresh ? more.next : (first.data?.nextAfter ?? null);
  async function loadMore() {
    const base = first.data;
    if (!base || next === null) return;
    setLoading(true);
    setFailed(false);
    try {
      const page = await api<ReviewPage>(`${path}${path.includes("?") ? "&" : "?"}after=${next}`);
      setMore((m) => ({
        base,
        rows: [...(m.base === base ? m.rows : []), ...page.reviews],
        next: page.nextAfter,
      }));
    } catch {
      // The button stays and says so, so they can try again.
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }
  const patch = (id: number, p: Partial<Review>) => setPatches((x) => ({ ...x, [id]: { ...x[id], ...p } }));
  return { first, rows, next, loading, failed, loadMore, patch };
}

function ShowMore({
  next,
  loading,
  failed = false,
  onMore,
}: {
  next: number | null;
  loading: boolean;
  failed?: boolean;
  onMore: () => void;
}) {
  const w = t();
  if (next === null) return null;
  return (
    <div style={{ padding: "0 16px 18px" }}>
      <button className="pill grey" disabled={loading} onClick={onMore}>
        {loading ? w.loading : failed ? w.loadMoreFailed : w.showMore}
      </button>
    </div>
  );
}

/** Screen 6: a shop's reviews for buyers. */
export function ReviewsView({ code, shopName }: { code: string; shopName: string }) {
  const w = t();
  const pages = useReviewPages(`/shops/${code}/reviews`);
  const d = pages.first.data;
  if (pages.first.error && !d) return <Failed text={pages.first.error} retry={pages.first.reload} />;
  if (!d) return <Loading />;
  return (
    <div className="app">
      <PageTitle text={w.reviewsWord} />
      <Average d={d} />
      {pages.rows.length === 0 ? (
        <p className="empty">{w.noReviewsYet}</p>
      ) : (
        <div className="g">
          {pages.rows.map((r) => (
            <ReviewItem key={r.id} r={r} shopName={shopName} />
          ))}
        </div>
      )}
      <ShowMore
        next={pages.next}
        loading={pages.loading}
        failed={pages.failed}
        onMore={() => void pages.loadMore()}
      />
    </div>
  );
}

/** Screen 7: the buyer of a delivered order gives 1 to 5 stars, words optional. */
export function RateView({
  code,
  id,
  shopName,
  nav,
}: {
  code: string;
  id: string;
  shopName: string;
  nav: Nav;
}) {
  const w = t();
  const order = useLoad(() => api<BuyerOrder>(`/shops/${code}/orders/${id}`), [code, id]);
  const [stars, setStars] = useState(0);
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (order.error) return <Failed text={order.error} retry={order.reload} />;
  const o = order.data;
  if (!o) return <Loading />;
  const items = o.items.map((i) => i.productName).join(", ");
  const delivered = o.events?.find((e) => e.status === "delivered")?.at;

  const send = async () => {
    setBusy(true);
    setError("");
    try {
      await api(`/shops/${code}/orders/${id}/review`, {
        body: { rating: stars, body: text.trim() || null, photos: photos.map((p) => p.key) },
      });
      hapticNotify("success");
      nav.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      <PageTitle text={w.orderNumber(o.number)} />
      <div className="ctr">
        <h2>{w.howWasIt}</h2>
        <p>{w.rateLine(items, shopName, delivered ? w.ago(delivered) : null)}</p>
      </div>
      <div className="bigstars" role="radiogroup">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            role="radio"
            aria-checked={stars === n}
            aria-label={`${n}`}
            className={n <= stars ? "" : "off"}
            onClick={() => {
              haptic();
              setStars(n);
            }}
          >
            ★
          </button>
        ))}
      </div>
      <div className="mini">{stars ? w.starWords[stars] : w.tapAStar}</div>
      <textarea
        className="ta"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={w.reviewPlaceholder}
        maxLength={1000}
      />
      <div className="gl">{ts().addPhotos}</div>
      <PhotoPicks
        photos={photos}
        onChange={setPhotos}
        max={3}
        upload={(f) => uploadTo(`/shops/${code}/orders/${id}/review-photo`, f)}
        onBusy={setUploading}
        onError={setError}
      />
      <p className="note">
        {ts().addPhotosHint} {w.reviewNote}
      </p>
      {error && <Notice text={error} error />}
      <div className="bar">
        <button className="pill blue" disabled={!stars || busy || uploading} onClick={() => void send()}>
          {busy ? w.loading : w.sendReview}
        </button>
      </div>
    </div>
  );
}

/** On the buyer's order page: their review, or "Rate this order" while they may. */
export function OrderReviewPart({
  o,
  code,
  shopName,
  nav,
}: {
  o: BuyerOrder;
  code: string;
  shopName: string;
  nav: Nav;
}) {
  const w = t();
  if (o.review)
    return (
      <>
        <div className="gl">{w.yourReview}</div>
        <div className="g">
          <ReviewItem
            r={{ id: 0, name: "", createdAt: "", repliedAt: null, ...o.review }}
            shopName={shopName}
          />
        </div>
      </>
    );
  if (!o.canReview) return null;
  return (
    <div className="g">
      <button className="it" onClick={() => nav.go({ name: "rate", code, id: o.publicId })}>
        <div className="tile" style={{ background: "#ff9500" }}>
          <Icon name="star" size={18} />
        </div>
        <span>{w.rateOrder}</span>
        <Chev />
      </button>
    </div>
  );
}

/** Screen 8: the owner's reviews, each with one reply. Managers and staff only read. */
export function ManageReviewsView({ code, me }: { code: string; me: Me }) {
  const w = t();
  const mine = me.shops.find((s) => s.code === code);
  const owner = mine?.role === "owner";
  const pages = useReviewPages(`/manage/${code}/reviews`);
  const [open, setOpen] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const d = pages.first.data;
  if (pages.first.error && !d) return <Failed text={pages.first.error} retry={pages.first.reload} />;
  if (!d) return <Loading />;

  const send = async (id: number) => {
    setBusy(true);
    setError("");
    try {
      await api(`/manage/${code}/reviews/${id}/reply`, { body: { reply: text.trim() } });
      hapticNotify("success");
      pages.patch(id, { reply: text.trim(), repliedAt: new Date().toISOString() });
      setOpen(null);
      setText("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app">
      <PageTitle text={w.reviewsWord} />
      <div className="g" style={{ marginTop: 6 }}>
        <div className="it kv">
          <div className="tile" style={{ background: "#ff9500" }}>
            <Icon name="star" size={18} />
          </div>
          <span>{w.average}</span>
          <em>
            {d.average !== null ? `${d.average.toFixed(1)} · ${w.reviewsCount(d.count)}` : w.noReviewsYet}
          </em>
        </div>
      </div>
      {error && <Notice text={error} error />}
      {pages.rows.length > 0 && (
        <>
          <div className="gl">{w.newest}</div>
          <div className="g">
            {pages.rows.map((r) => (
              <ReviewItem key={r.id} r={r} shopName={mine?.name ?? ""} owner={owner} showOrder>
                {owner && !r.reply && open !== r.id && (
                  <div className="act">
                    <button
                      onClick={() => {
                        setOpen(r.id);
                        setText("");
                      }}
                    >
                      {w.reply}
                    </button>
                  </div>
                )}
                {owner && open === r.id && (
                  <div className="reply-box">
                    <textarea
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      placeholder={w.replyPlaceholder}
                      maxLength={500}
                      autoFocus
                    />
                    <div className="act">
                      <button className="grey" onClick={() => setOpen(null)}>
                        {w.cancel}
                      </button>
                      <button disabled={!text.trim() || busy} onClick={() => void send(r.id)}>
                        <b>{w.sendReply}</b>
                      </button>
                    </div>
                  </div>
                )}
              </ReviewItem>
            ))}
          </div>
        </>
      )}
      <ShowMore
        next={pages.next}
        loading={pages.loading}
        failed={pages.failed}
        onMore={() => void pages.loadMore()}
      />
    </div>
  );
}

/** The admin's view of a shop's reviews: hidden ones too, with Hide (a reason) and Show. */
export function AdminShopReviewsView({ id, shopName, me }: { id: number; shopName: string; me: Me }) {
  const w = t();
  const may = me.platformRole === "super_admin" || me.platformRole === "support";
  const pages = useReviewPages(`/admin/shops/${id}/reviews`);
  const [hiding, setHiding] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const d = pages.first.data;
  if (pages.first.error && !d) return <Failed text={pages.first.error} retry={pages.first.reload} />;
  if (!d) return <Loading />;

  const act = async (reviewId: number, action: "hide" | "show") => {
    setBusy(true);
    setError("");
    try {
      await api(`/admin/reviews/${reviewId}/${action}`, {
        body: action === "hide" ? { reason: reason.trim() } : {},
      });
      hapticNotify("success");
      pages.patch(
        reviewId,
        action === "hide"
          ? { hiddenAt: new Date().toISOString(), hiddenReason: reason.trim() }
          : { hiddenAt: null, hiddenReason: null },
      );
      setHiding(null);
      setReason("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app">
      <PageTitle text={w.reviewsWord} />
      {error && <Notice text={error} error />}
      {pages.rows.length === 0 ? (
        <p className="empty">{w.noReviewsYet}</p>
      ) : (
        <div className="g" style={{ marginTop: 6 }}>
          {pages.rows.map((r) => (
            <ReviewItem key={r.id} r={r} shopName={shopName} showOrder>
              {r.hiddenAt && (
                <p className="hid-note">
                  <span className="cp no">{w.hiddenWord}</span> {r.hiddenReason}
                </p>
              )}
              {r.flags && r.flags.length > 0 && (
                <p className="hid-note">
                  <span className="cp wa">{w.checkWord}</span>{" "}
                  {r.flags.map((f) => w.reviewFlag[f] ?? f).join(" · ")}
                </p>
              )}
              {may && hiding !== r.id && (
                <div className="act">
                  {r.hiddenAt ? (
                    <button disabled={busy} onClick={() => void act(r.id, "show")}>
                      {w.showReview}
                    </button>
                  ) : (
                    <button
                      className="red"
                      onClick={() => {
                        setHiding(r.id);
                        setReason("");
                      }}
                    >
                      {w.hideReview}
                    </button>
                  )}
                </div>
              )}
              {may && hiding === r.id && (
                <div className="reply-box">
                  <textarea
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder={w.hideReason}
                    maxLength={300}
                    autoFocus
                  />
                  <NeedLetters text={reason} min={5} />
                  <div className="act">
                    <button className="grey" onClick={() => setHiding(null)}>
                      {w.cancel}
                    </button>
                    <button
                      className="red"
                      disabled={letters(reason) < 5 || busy}
                      onClick={() => void act(r.id, "hide")}
                    >
                      <b>{w.hideConfirm}</b>
                    </button>
                  </div>
                </div>
              )}
            </ReviewItem>
          ))}
        </div>
      )}
      <ShowMore
        next={pages.next}
        loading={pages.loading}
        failed={pages.failed}
        onMore={() => void pages.loadMore()}
      />
    </div>
  );
}

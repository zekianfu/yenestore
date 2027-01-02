/**
 * The search (1 Jan 2027, design-renders-2027-01-01-search/1-search.png and 2-results.png):
 *   1b  before typing: recent, popular, what you looked at
 *   1c  while typing: words, the category, items and shops
 *   1d  in a shop: this shop or all shops
 *   2a  results, with what was read from the words as filters that can be taken off
 *   2b  the Filters page
 *   2c  a fixed spelling, said so
 *   2d  no exact match: the closest, and "Tell me when one comes in"
 * The page's place holds the search as text (lib/find.ts), so Back returns to the same results.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Nav, Route } from "../App";
import { Icon, ProductArt } from "../components/Icon";
import { api, type MarketItem, type Me } from "../lib/api";
import {
  alertFor,
  chipText,
  chosenLook,
  filtersOn,
  forgetSearches,
  MOST_LETTERS,
  nearLook,
  NO_LOOK,
  placeOf,
  priceAt,
  PRICE_STEPS,
  readLook,
  recentSearches,
  rememberSearch,
  say,
  setLastLook,
  SORTS,
  typedPart,
  withoutChip,
  writeLook,
  type FilterGroup,
  type FindChip,
  type FindFilters,
  type FindHome,
  type FindStart,
  type Found,
  type Look,
  type Suggestions,
  type YesNo,
} from "../lib/find";
import { t } from "../lib/i18n";
import { tf } from "../lib/i18n-find";
import { tph } from "../lib/i18n-photo";
import { useDebounced, useKeptLoad, useLoad } from "../lib/load";
import { etb } from "../lib/money";
import { haptic, hapticNotify } from "../lib/telegram";
import { Toggle } from "./BillingViews";
import { Chev, Failed, Loading, PageTitle } from "./common";
import { ItemCard, ShopRow } from "./MarketViews";
import { PeopleSearchLink } from "./ThingViews";
import { PhotoBox, PhotoResults } from "./PhotoFindViews";

const idOf = (p: MarketItem) => `${p.shop.code}/${p.publicId}`;

// ── The field ────────────────────────────────────────────────

/** The closed field on a page that isn't the search: a tap opens it. */
export function FindBox({ text, onOpen }: { text: string; onOpen: () => void }) {
  return (
    <button
      className="sf"
      onClick={() => {
        haptic();
        onOpen();
      }}
    >
      <Icon name="search" size={19} stroke={2} />
      <span>{text}</span>
    </button>
  );
}

function FindField({
  nav,
  input,
  value,
  placeholder,
  auto,
  onText,
  onGo,
  onFocus,
  onCancel,
  noCamera,
}: {
  nav: Nav;
  input: RefObject<HTMLInputElement | null>;
  value: string;
  placeholder: string;
  /** Opens with the keyboard up. */
  auto: boolean;
  onText: (v: string) => void;
  onGo: () => void;
  onFocus: () => void;
  /** Back to the results under it. */
  onCancel?: () => void;
  /** In a shop that shows no other shops. */
  noCamera: boolean;
}) {
  const f = tf();
  return (
    <form
      className="sf-line"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        input.current?.blur();
        onGo();
      }}
    >
      <PhotoBox nav={nav} hidden={noCamera}>
        <label className="sf">
          <Icon name="search" size={19} stroke={2} />
          <input
            ref={input}
            value={value}
            onChange={(e) => onText(e.target.value)}
            onFocus={onFocus}
            placeholder={placeholder}
            aria-label={placeholder}
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            autoFocus={auto}
            maxLength={MOST_LETTERS}
          />
          {value && (
            <button
              type="button"
              className="sf-x"
              aria-label={f.clearField}
              onClick={() => {
                onText("");
                input.current?.focus();
              }}
            >
              <i>
                <Icon name="x" size={12} stroke={3} />
              </i>
            </button>
          )}
        </label>
      </PhotoBox>
      {onCancel && (
        <button type="button" className="sf-no" onClick={onCancel}>
          {f.cancel}
        </button>
      )}
    </form>
  );
}

// ── The page ─────────────────────────────────────────────────

/** The search across every open shop. */
export function MarketFindView({ look = "", me, nav }: { look?: string; me: Me; nav: Nav }) {
  const f = tf();
  const route = (next: string): FindRoute => ({ name: "marketSearch", ...(next ? { look: next } : {}) });
  if (readLook(look).v)
    return (
      <PhotoResults key={readLook(look).q} look={look} nav={nav}>
        <Results key={look} look={look} code={undefined} nav={nav} route={route} />
      </PhotoResults>
    );
  return <FindPage look={look} me={me} nav={nav} title={t().search} placeholder={f.example} route={route} />;
}

/** A shop's Search tab: its own items, or every shop's. `idle` is what it shows before typing. */
export function ShopFindView({
  code,
  shopName,
  look = "",
  all = false,
  canAll,
  idle,
  me,
  nav,
}: {
  code: string;
  shopName: string;
  look?: string;
  all?: boolean;
  /** False when the shop's plan hides other shops. */
  canAll: boolean;
  idle: ReactNode;
  me: Me;
  nav: Nav;
}) {
  const everywhere = all && canAll;
  const route = (next: string, wide = everywhere): FindRoute => ({
    name: "search",
    code,
    ...(next ? { look: next } : {}),
    ...(next && wide ? { all: true as const } : {}),
  });
  return (
    <FindPage
      look={look}
      me={me}
      nav={nav}
      title={shopName}
      placeholder={tf().inShop(shopName)}
      shop={{ code, name: shopName, all: everywhere, canAll }}
      onAll={(wide) => nav.replace(route(look, wide))}
      idle={idle}
      route={route}
    />
  );
}

export type FindRoute = Extract<Route, { name: "marketSearch" | "search" }>;
interface ShopPart {
  code: string;
  name: string;
  /** Looking in every shop, from inside this one. */
  all: boolean;
  canAll: boolean;
}

function FindPage({
  look,
  me,
  nav,
  title,
  placeholder,
  shop,
  idle,
  route,
  onAll,
}: {
  look: string;
  me: Me;
  nav: Nav;
  title: string;
  placeholder: string;
  shop?: ShopPart;
  idle?: ReactNode;
  /** `all`: in every shop, or only in this one (left out: as now). */
  route: (look: string, all?: boolean) => FindRoute;
  onAll?: (all: boolean) => void;
}) {
  const f = tf();
  const [q, setQ] = useState(() => readLook(look).q);
  const [typing, setTyping] = useState(!look);
  const input = useRef<HTMLInputElement>(null);
  /** Words from a list put in the box, to go on typing. */
  const fill = (words: string) => {
    setQ(words);
    input.current?.focus();
  };
  useEffect(() => setLastLook(look, shop?.code), [look, shop?.code]);

  /** A new search: what was chosen for the last one doesn't stay on. */
  const open = (next: Partial<Look>) => {
    if (next.q) rememberSearch(me.id, next.q);
    const text = writeLook({ ...NO_LOOK, ...next });
    if (!text) return;
    haptic();
    (document.activeElement as HTMLElement | null)?.blur();
    setQ(next.q ?? "");
    setTyping(false);
    if (text !== look) nav.replace(route(text));
  };
  // Where the suggestions and results come from.
  const code = shop && !shop.all ? shop.code : undefined;
  return (
    <div className="app plain find">
      <PageTitle text={title} />
      <FindField
        nav={nav}
        input={input}
        value={q}
        placeholder={placeholder}
        auto={!look && !shop}
        noCamera={!!shop && !shop.canAll}
        onText={(v) => {
          setQ(v);
          setTyping(true);
          // Cleared: the tab opens empty next time.
          if (!v) setLastLook("", shop?.code);
        }}
        onFocus={() => setTyping(true)}
        onGo={() => open({ q: q.trim() })}
        onCancel={
          look && typing
            ? () => {
                (document.activeElement as HTMLElement | null)?.blur();
                setQ(readLook(look).q);
                setTyping(false);
                setLastLook(look, shop?.code);
              }
            : undefined
        }
      />
      {shop?.canAll && (look || q.trim()) && (
        <div className="seg">
          {[false, true].map((all) => (
            <button
              key={String(all)}
              className={shop.all === all ? "s" : ""}
              aria-pressed={shop.all === all}
              onClick={() => {
                if (shop.all === all) return;
                haptic();
                // Still typing, with no results yet: those words, in the other place.
                if (!look || typing) {
                  const text = writeLook({ ...NO_LOOK, q });
                  if (!text) return;
                  nav.replace(route(text, all));
                } else onAll?.(all);
              }}
            >
              {all ? f.allShops : f.thisShop}
            </button>
          ))}
        </div>
      )}
      {!typing ? (
        <Results
          key={`${code ?? ""}?${look}`}
          look={look}
          code={code}
          shop={shop}
          nav={nav}
          route={route}
          onAll={onAll}
        />
      ) : q.trim() ? (
        <Suggest q={q} code={code} nav={nav} onOpen={open} onFill={fill} />
      ) : idle ? (
        idle
      ) : (
        <Start me={me} nav={nav} onOpen={open} onFill={fill} />
      )}
    </div>
  );
}

// ── 1b: before anything is typed ─────────────────────────────

function Start({
  me,
  nav,
  onOpen,
  onFill,
}: {
  me: Me;
  nav: Nav;
  onOpen: (next: Partial<Look>) => void;
  onFill: (words: string) => void;
}) {
  const f = tf();
  const [recent, setRecent] = useState(() => recentSearches(me.id));
  const start = useKeptLoad("find:start", () => api<FindStart>("/find/start"));
  const [asking, setAsking] = useState(false);
  const [forgotten, setForgotten] = useState(false);
  const d = start.data;
  return (
    <>
      {recent.length > 0 && (
        <section className="fd">
          <div className="sh">
            <b>{f.recent}</b>
            <button
              onClick={() => {
                haptic();
                forgetSearches(me.id);
                setRecent([]);
              }}
            >
              {f.clear}
            </button>
          </div>
          {recent.map((words) => (
            <WordRow
              key={words}
              icon="clock"
              words={words}
              onOpen={() => onOpen({ q: words })}
              onFill={onFill}
            />
          ))}
        </section>
      )}
      {d && d.popular.length > 0 && (
        <section className="fd">
          <div className="sh">
            <b>{f.popular}</b>
          </div>
          <div className="chips wrap">
            {d.popular.map((words) => (
              <button key={words} className="chip" onClick={() => onOpen({ q: words })}>
                {words}
              </button>
            ))}
          </div>
        </section>
      )}
      {d && d.looked.length > 0 && !forgotten && (
        <section className="fd">
          <div className="sh">
            <b>{f.lookedAt}</b>
            <button onClick={() => setAsking(true)}>{f.clear}</button>
          </div>
          <CardsRow items={d.looked} nav={nav} />
        </section>
      )}
      {asking && (
        <ForgetSheet
          onClose={() => setAsking(false)}
          onDone={() => {
            setAsking(false);
            setForgotten(true);
            start.reload();
          }}
        />
      )}
    </>
  );
}

/** The row comes from what For you learned, so clearing it says that starts again too. */
function ForgetSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const f = tf();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const clear = async () => {
    setBusy(true);
    setError("");
    try {
      await api("/me/foryou/history", { method: "DELETE" });
      hapticNotify("success");
      onDone();
    } catch (e) {
      hapticNotify("error");
      setError(e instanceof Error ? e.message : t().errSomething);
      setBusy(false);
    }
  };
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div
        className="sheet leave-sheet"
        role="dialog"
        aria-label={f.clearLooked}
        onClick={(e) => e.stopPropagation()}
      >
        <h2>
          {f.clearLooked}
          <small>{error || f.clearLookedSay}</small>
        </h2>
        <div className="leave-acts">
          <button className="pill grey red-text" disabled={busy} onClick={() => void clear()}>
            {f.clear}
          </button>
          <button className="pill grey" disabled={busy} onClick={onClose}>
            {f.cancel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** One search in a list: a tap makes it, the arrow puts its words in the box to change them. */
function WordRow({
  icon,
  words,
  typed,
  onOpen,
  onFill,
}: {
  icon: string;
  words: string;
  /** What is typed so far: that part shows bold. */
  typed?: string;
  onOpen: () => void;
  onFill: (words: string) => void;
}) {
  const [bold, rest] = typedPart(words, typed ?? "");
  return (
    <div className="sg">
      <button className="sg-main" onClick={onOpen}>
        <Icon name={icon} size={20} />
        <span>
          {bold && <b>{bold}</b>}
          {rest}
        </span>
      </button>
      <button
        className="sg-fill"
        aria-label={tf().useWords(words)}
        onClick={() => {
          haptic();
          onFill(words);
        }}
      >
        <Icon name="fill" size={19} />
      </button>
    </div>
  );
}

/** Items side by side, to slide through. */
function CardsRow({ items, nav, words }: { items: MarketItem[]; nav: Nav; words?: string }) {
  return (
    <div className="cards-x">
      {items.map((p) => (
        <ItemCard key={idOf(p)} p={p} nav={nav} found={words} />
      ))}
    </div>
  );
}

// ── 1c: while typing ─────────────────────────────────────────

function Suggest({
  q,
  code,
  nav,
  onOpen,
  onFill,
}: {
  q: string;
  code: string | undefined;
  nav: Nav;
  onOpen: (next: Partial<Look>) => void;
  onFill: (words: string) => void;
}) {
  const f = tf();
  const typed = useDebounced(q.trim(), 150);
  const found = useLoad(
    () =>
      api<Suggestions>(`/find/suggest?q=${encodeURIComponent(typed)}${code ? `&shop=${code}` : ""}`).then(
        (d) => ({
          typed,
          ...d,
        }),
      ),
    [typed, code],
  );
  const d = found.data;
  const words = d?.words ?? [];
  const cat = d?.category;
  return (
    <div className="fd-list" onPointerDown={() => (document.activeElement as HTMLElement | null)?.blur()}>
      {words.map((x) => (
        <WordRow key={x} icon="search" words={x} typed={q} onOpen={() => onOpen({ q: x })} onFill={onFill} />
      ))}
      {/* Nothing to offer, or no connection: the words can still be searched as they are. */}
      {words.length === 0 && (found.error || (d && d.typed === q.trim())) && (
        <div className="sg">
          <button className="sg-main" onClick={() => onOpen({ q: q.trim() })}>
            <Icon name="search" size={20} />
            <span>{f.searchFor(q.trim())}</span>
          </button>
        </div>
      )}
      {cat && (
        <div className="sg">
          <button
            className="sg-main"
            onClick={() => onOpen({ q: cat.words ?? "", tags: [`cat:${cat.key}`] })}
          >
            <Icon name="grid" size={20} />
            <span>
              {cat.words ? <Bold text={cat.words} typed={q} /> : say(cat.label)}
              <small>{cat.words ? f.inCategory(say(cat.label), cat.items) : f.count(cat.items)}</small>
            </span>
            <Chev />
          </button>
        </div>
      )}
      {d && d.items.length > 0 && (
        <section className="fd">
          <div className="sh">
            <b>{f.items}</b>
          </div>
          {d.items.map((p) => (
            <div className="sg p" key={idOf(p)}>
              <button
                className="sg-main"
                onClick={() =>
                  nav.go({
                    name: "product",
                    code: p.shop.code,
                    id: p.publicId,
                    ...(code ? {} : { from: "market" as const }),
                    found: d.typed,
                  })
                }
              >
                <div className="ph">
                  <ProductArt src={p.photo} type={p.shop.type} size={24} />
                </div>
                <span>
                  {p.name}
                  <small>{[etb(p.priceFrom), !code && p.shop.name].filter(Boolean).join(" · ")}</small>
                </span>
              </button>
            </div>
          ))}
        </section>
      )}
      {d && d.shops.length > 0 && (
        <section className="fd">
          <div className="sh">
            <b>{f.shops}</b>
          </div>
          {d.shops.map((s) => (
            <ShopRow key={s.code} s={s} nav={nav} />
          ))}
        </section>
      )}
    </div>
  );
}
function Bold({ text, typed }: { text: string; typed: string }) {
  const [bold, rest] = typedPart(text, typed);
  return (
    <>
      {bold && <b>{bold}</b>}
      {rest}
    </>
  );
}

// ── 2a, 2c, 2d: results ──────────────────────────────────────

/** Results already loaded: Back from an item shows them at once, however far down the page. */
interface Kept {
  at: number;
  first: Found;
  items: MarketItem[];
  next: number | null;
}
const kept = new Map<string, Kept>();
const KEEP_MS = 5 * 60_000;
function keep(key: string, value: Kept) {
  kept.delete(key);
  kept.set(key, value);
  for (const old of kept.keys()) {
    if (kept.size <= 20) break;
    kept.delete(old);
  }
  return value;
}

function useFound(look: string, code: string | undefined) {
  const path = `/find?${look}${code ? `&shop=${code}` : ""}`;
  const [found, setFound] = useState<Kept | null>(() => {
    const old = kept.get(path);
    return old && Date.now() - old.at < KEEP_MS ? old : null;
  });
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(0);
  const [more, setMore] = useState<"" | "loading" | "failed">("");
  const have = found !== null;
  useEffect(() => {
    if (have) return;
    let alive = true;
    api<Found>(path).then(
      (d) => {
        if (!alive) return;
        setError(null);
        setFound(keep(path, { at: Date.now(), first: d, items: d.items, next: d.next }));
      },
      (e: unknown) => alive && setError(e instanceof Error ? e.message : t().errSomething),
    );
    return () => {
      alive = false;
    };
  }, [path, have, n]);
  const busy = useRef(false);
  const loadMore = useCallback(async () => {
    if (!found?.next || busy.current) return;
    busy.current = true;
    setMore("loading");
    try {
      const page = await api<Found>(`${path}&page=${found.next}`);
      // A paid item shown first comes again in its own place: once is enough.
      const seen = new Set(found.items.map(idOf));
      const items = [...found.items, ...page.items.filter((p) => !seen.has(idOf(p)))];
      setFound(keep(path, { ...found, items, next: page.next }));
      setMore("");
    } catch {
      setMore("failed");
    } finally {
      busy.current = false;
    }
  }, [found, path]);
  return { found, error, reload: () => setN((x) => x + 1), more, loadMore };
}

function Results({
  look: text,
  code,
  shop,
  nav,
  route,
  onAll,
}: {
  look: string;
  code: string | undefined;
  shop?: ShopPart;
  nav: Nav;
  route: (look: string) => FindRoute;
  onAll?: (all: boolean) => void;
}) {
  const f = tf();
  const look = readLook(text);
  const r = useFound(text, code);
  const [sorting, setSorting] = useState(false);
  if (r.error && !r.found) return <Failed text={r.error} retry={r.reload} />;
  if (!r.found) return <Loading />;
  const d = r.found.first;
  const change = (next: Look) => nav.replace(route(writeLook(next)));
  // Without results only filters someone chose show here: those read from the words are in the box.
  const chips = d.total > 0 ? d.chips : d.chips.filter((c) => c.without === undefined);
  const on = filtersOn(look);
  const openFilters = () => {
    haptic();
    nav.go({
      name: "findFilters",
      of: route(text),
      look: writeLook(chosenLook(look, d)),
      ...(code ? { code } : {}),
    });
  };
  // Saved with the spelling that was fixed, not the mistake.
  const wanted = d.fixed ? { ...look, q: d.fixed.to } : look;
  const tell = !look.v && (
    <>
      <TellMe look={wanted} chips={d.chips} text={d.total > 0 ? f.tellMeMore : f.tellMe} nav={nav} />
      {/* The same words among the things people sell without a shop. */}
      {!code && wanted.q && <PeopleSearchLink words={wanted.q} nav={nav} />}
    </>
  );
  // "Selam shoes" means the shop; "red shoes size 46" means shoes, and the shop can wait.
  const shopsFirst = !d.chips.some((c) => c.without !== undefined && c.group !== "cat");
  const shops = d.shops.length > 0 && (
    <div className="fd-shops">
      {d.shops.slice(0, d.total > 0 ? 2 : 5).map((s) => (
        <ShopRow key={s.code} s={s} nav={nav} />
      ))}
    </div>
  );
  return (
    <>
      {d.fixed && (
        <p className="hint">
          {f.showing[0]}
          <b>{d.fixed.to}</b>
          {f.showing[1]}
          <br />
          {f.searchInstead[0]}
          <button onClick={() => change({ ...look, exact: true })}>{d.fixed.from}</button>
          {f.searchInstead[1]}
        </p>
      )}
      {shopsFirst && shops}
      {/* All of it is gone in a shop: the other shops come before anything else. */}
      {d.total === 0 && shop && code && (
        <p className="hint">
          {f.nothingAt(shop.name)[0]}
          <b>{d.q || d.chips.map(chipText).join(", ")}</b>
          {f.nothingAt(shop.name)[1]}
        </p>
      )}
      {d.total === 0 && !code && tell}
      {chips.length > 0 && (
        <div className="und">
          {chips.map((c) => (
            <button
              key={`${c.group}:${c.key}`}
              aria-label={f.takeOff(chipText(c))}
              onClick={() => {
                haptic();
                change(withoutChip(look, c));
              }}
            >
              {chipText(c)}
              <Icon name="x" size={13} stroke={2.6} />
            </button>
          ))}
        </div>
      )}
      {(d.total > 0 || on > 0) && (
        <div className="ctl">
          <span>{f.count(d.total)}</span>
          <button
            aria-haspopup="dialog"
            onClick={() => {
              haptic();
              setSorting(true);
            }}
          >
            {look.v && d.sort === "best" ? tph().mostAlike : f.sorts[d.sort]}
            <Icon name="down" size={16} stroke={2.4} />
          </button>
          <button onClick={openFilters}>
            <Icon name="sliders" size={18} stroke={2.2} />
            {f.filters}
            {on > 0 && <i>{on}</i>}
          </button>
        </div>
      )}
      {d.total > 0 ? (
        <>
          <div className="grid">
            {r.found.items.map((p) => (
              <ItemCard key={idOf(p)} p={p} nav={nav} found={d.q} inShop={!!code} />
            ))}
          </div>
          <More next={r.found.next} state={r.more} onMore={() => void r.loadMore()} />
          {r.found.next === null && !code && tell}
        </>
      ) : (
        <>
          {!(shop && code) && (
            <p className="hint">
              {look.v
                ? tph().nothing
                : d.near.length || d.shops.length
                  ? f.nothing
                  : `${f.nothing} ${f.tryOther}`}
            </p>
          )}
          {d.others && (
            <section className="fd">
              <div className="sh">
                <b>{f.fromOthers}</b>
                {d.others.total > d.others.items.length && onAll && (
                  <button onClick={() => onAll(true)}>{f.seeAllCount(d.others.total)}</button>
                )}
              </div>
              <div className="grid">
                {d.others.items.map((p) => (
                  <ItemCard key={idOf(p)} p={p} nav={nav} found={d.q} />
                ))}
              </div>
            </section>
          )}
          {d.near.map((row) => (
            <section className="fd" key={row.title.en}>
              <div className="sh">
                <b>{say(row.title)}</b>
                {(row.shop || (row.q && row.total > row.items.length)) && (
                  <button
                    onClick={() => {
                      haptic();
                      if (row.shop) nav.go({ name: "shop", code: row.shop });
                      else nav.go(route(writeLook(nearLook(look, row))));
                    }}
                  >
                    {f.seeAllCount(row.total)}
                  </button>
                )}
              </div>
              <CardsRow items={row.items} nav={nav} words={d.q} />
            </section>
          ))}
        </>
      )}
      {!shopsFirst && r.found.next === null && shops}
      {sorting && (
        <SortSheet
          now={d.sort}
          best={look.v ? tph().mostAlike : f.sorts.best}
          onClose={() => setSorting(false)}
          onPick={(sort) => {
            setSorting(false);
            if (sort !== d.sort) change({ ...look, sort });
          }}
        />
      )}
    </>
  );
}

/** Further results load by themselves near the end of the page; the button is there if that fails. */
function More({
  next,
  state,
  onMore,
}: {
  next: number | null;
  state: "" | "loading" | "failed";
  onMore: () => void;
}) {
  const w = t();
  const end = useRef<HTMLDivElement>(null);
  const latest = useRef(onMore);
  useEffect(() => {
    latest.current = onMore;
  });
  useEffect(() => {
    const el = end.current;
    if (!el || next === null || state !== "") return;
    const o = new IntersectionObserver(([e]) => e?.isIntersecting && latest.current(), {
      rootMargin: "0px 0px 700px",
    });
    o.observe(el);
    return () => o.disconnect();
  }, [next, state]);
  if (next === null) return null;
  return (
    <div ref={end} style={{ padding: "0 16px 18px" }}>
      <button className="pill grey" disabled={state === "loading"} onClick={onMore}>
        {state === "loading" ? w.loading : state === "failed" ? w.loadMoreFailed : tf().more}
      </button>
    </div>
  );
}

function SortSheet({
  now,
  best,
  onPick,
  onClose,
}: {
  now: Found["sort"];
  best: string;
  onPick: (sort: Found["sort"]) => void;
  onClose: () => void;
}) {
  const f = tf();
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={f.sort} onClick={(e) => e.stopPropagation()}>
        <h2>{f.sort}</h2>
        <div className="g nt">
          {SORTS.map((s) => (
            <button
              key={s}
              className="it"
              aria-pressed={s === now}
              onClick={() => {
                haptic();
                onPick(s);
              }}
            >
              <span>{s === "best" ? best : f.sorts[s]}</span>
              {s === now && (
                <span className="ck">
                  <Icon name="check" size={20} stroke={2.4} />
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** One row that saves the search as an alert. */
function TellMe({ look, chips, text, nav }: { look: Look; chips: FindChip[]; text: string; nav: Nav }) {
  const a = alertFor(look, chips);
  if (!a.label) return null;
  const price = chips.find((c) => c.group === "price");
  return (
    <div className="g">
      <button
        className="it tall"
        onClick={() => {
          haptic();
          nav.go({ name: "alertEdit", ...a });
        }}
      >
        <div className="tile" style={{ background: "#ff9500" }}>
          <Icon name="bell" size={17} />
        </div>
        <span>
          {text}
          <small className="sub">
            {[a.label, a.price && price && chipText(price)].filter(Boolean).join(" · ")}
          </small>
        </span>
        <Chev />
      </button>
    </div>
  );
}

// ── 2b: the Filters page ─────────────────────────────────────

/** Long lists show their biggest few first. */
const FIRST = 4;
/** The rest are short words, which sit side by side. */
const LISTS = new Set(["cat", "brand", "area"]);

export function FiltersView({
  of,
  look: start,
  code,
  nav,
}: {
  /** The results these are for: "Show 8 items" goes back to them. */
  of: FindRoute;
  look: string;
  code?: string;
  nav: Nav;
}) {
  const f = tf();
  const [look, setLook] = useState(() => readLook(start));
  const text = writeLook(look);
  const asked = useDebounced(text, 250);
  const list = useLoad(
    () =>
      api<FindFilters>(`/find/filters?${asked}${code ? `&shop=${code}` : ""}`).then((d) => ({ asked, ...d })),
    [asked, code],
  );
  const d = list.data;
  if (list.error && !d) return <Failed text={list.error} retry={list.reload} />;
  if (!d) return <Loading />;
  // Numbers of the choice before this one never pass for its own.
  const fresh = d.asked === text;
  const toggle = (group: string, key: string) => {
    haptic();
    const tag = `${group}:${key}`;
    setLook((l) => ({
      ...l,
      tags: l.tags.includes(tag) ? l.tags.filter((x) => x !== tag) : [...l.tags, tag],
    }));
  };
  const isOn = (group: string, key: string) => look.tags.includes(`${group}:${key}`);
  const yesNo: [YesNo, string][] = [
    ["sale", f.onSale],
    ["rated", f.rated],
    ["verified", f.verified],
    ["stock", f.inStock],
  ];
  const show = () => {
    const wrong = look.min !== null && look.max !== null && look.min > look.max;
    const next = writeLook(wrong ? { ...look, min: look.max, max: look.min } : look);
    const { look: _, ...place } = of;
    nav.backWith({ ...place, ...(next ? { look: next } : {}) });
  };
  return (
    <div className="app own filters">
      <PageTitle text={f.filters} />
      {d.price && d.price.max > d.price.min && (
        <PriceFilter
          range={{ min: Math.floor(d.price.min / 100), max: Math.ceil(d.price.max / 100) }}
          min={look.min}
          max={look.max}
          onChange={(min, max) => setLook((l) => ({ ...l, min, max }))}
        />
      )}
      {d.groups.map((g) =>
        g.key === "colour" ? (
          <section key={g.key}>
            <div className="gl">
              {[say(g.label), ...g.values.filter((v) => isOn("colour", v.key)).map((v) => say(v.label))].join(
                " · ",
              )}
            </div>
            <div className="sw">
              {g.values.map((v) => (
                <button
                  key={v.key}
                  className={isOn("colour", v.key) ? "s" : ""}
                  style={{ background: v.hex }}
                  aria-label={`${say(v.label)}, ${f.count(v.items)}`}
                  aria-pressed={isOn("colour", v.key)}
                  onClick={() => toggle("colour", v.key)}
                />
              ))}
            </div>
          </section>
        ) : LISTS.has(g.key) ? (
          <FilterList key={g.key} g={g} isOn={isOn} onPick={toggle} />
        ) : (
          <section key={g.key}>
            <div className="gl">{say(g.label)}</div>
            <div className="chips">
              {g.values.map((v) => (
                <button
                  key={v.key}
                  className={`chip${isOn(g.key, v.key) ? " s" : ""}`}
                  aria-label={`${say(v.label)}, ${f.count(v.items)}`}
                  aria-pressed={isOn(g.key, v.key)}
                  onClick={() => toggle(g.key, v.key)}
                >
                  {say(v.label)}
                </button>
              ))}
            </div>
          </section>
        ),
      )}
      <div className="g nt">
        {yesNo
          .filter(([k]) => look[k] || d[k] > 0)
          .map(([k, label]) => (
            <div className="it" key={k}>
              <span>{label}</span>
              <em>{d[k].toLocaleString("en-US")}</em>
              <Toggle on={look[k]} label={label} onChange={(on) => setLook((l) => ({ ...l, [k]: on }))} />
            </div>
          ))}
      </div>
      <div className="bar">
        <button
          className="pill grey clear"
          disabled={filtersOn(look) === 0}
          onClick={() => {
            haptic();
            setLook((l) => ({ ...NO_LOOK, q: l.q, sort: l.sort, v: l.v }));
          }}
        >
          {f.clear}
        </button>
        <button className={`pill blue${fresh ? "" : " wait"}`} onClick={show}>
          {d.total > 0 ? f.show(d.total) : f.showClosest}
        </button>
      </div>
    </div>
  );
}

function FilterList({
  g,
  isOn,
  onPick,
}: {
  g: FilterGroup;
  isOn: (group: string, key: string) => boolean;
  onPick: (group: string, key: string) => void;
}) {
  const f = tf();
  const [all, setAll] = useState(false);
  // What is chosen stays in sight, also when it is far down the list.
  const first = g.values.filter((v, i) => all || i < FIRST || isOn(g.key, v.key));
  return (
    <section>
      <div className="gl">{say(g.label)}</div>
      <div className="g nt">
        {first.map((v) => (
          <button
            key={v.key}
            className="it"
            aria-pressed={isOn(g.key, v.key)}
            onClick={() => onPick(g.key, v.key)}
          >
            <span>{say(v.label)}</span>
            <em>{v.items.toLocaleString("en-US")}</em>
            <i className={`box${isOn(g.key, v.key) ? " on" : ""}`}>
              {isOn(g.key, v.key) && <Icon name="check" size={15} stroke={3} />}
            </i>
          </button>
        ))}
        {!all && first.length < g.values.length && (
          <button className="it more" onClick={() => setAll(true)}>
            <span>{f.allOf(g.values.length, say(g.label))}</span>
            <Icon name="down" size={17} stroke={2.2} />
          </button>
        )}
      </div>
    </section>
  );
}

const digits = (v: string) => {
  const n = v.replace(/\D/g, "").slice(0, 9);
  return n ? Number(n) : null;
};
function PriceFilter({
  range,
  min,
  max,
  onChange,
}: {
  /** The cheapest and the dearest there is, in whole ETB. */
  range: { min: number; max: number };
  min: number | null;
  max: number | null;
  onChange: (min: number | null, max: number | null) => void;
}) {
  const f = tf();
  const low = placeOf(min ?? range.min, range.min, range.max);
  const high = max === null ? PRICE_STEPS : placeOf(max, range.min, range.max);
  const say = (n: number | null) => (n === null ? "" : n.toLocaleString("en-US"));
  return (
    <section>
      <div className="gl">{f.price}</div>
      <div className="two-in">
        {(
          [
            ["min", f.from, min, range.min],
            ["max", f.to, max, range.max],
          ] as const
        ).map(([k, label, v, end]) => (
          <label key={k}>
            <span>{label}</span>
            <input
              value={say(v)}
              placeholder={say(end)}
              inputMode="numeric"
              enterKeyHint="done"
              aria-label={k === "min" ? f.lowest : f.highest}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              onChange={(e) => {
                const n = digits(e.target.value);
                onChange(k === "min" ? n : min, k === "max" ? n : max);
              }}
            />
          </label>
        ))}
      </div>
      <div className="rng">
        <i style={{ left: `${Math.min(low, high)}%`, right: `${100 - Math.max(low, high)}%` }} />
        {(["min", "max"] as const).map((k) => (
          <input
            key={k}
            type="range"
            min={0}
            max={PRICE_STEPS}
            value={k === "min" ? low : high}
            aria-label={k === "min" ? f.lowest : f.highest}
            aria-valuetext={etb((k === "min" ? (min ?? range.min) : (max ?? range.max)) * 100)}
            onChange={(e) => {
              const at = Number(e.target.value);
              const price = priceAt(at, range.min, range.max);
              // The two never pass each other; at an end there is no limit.
              if (k === "min") onChange(at <= 0 ? null : Math.min(price, max ?? price), max);
              else onChange(min, at >= PRICE_STEPS ? null : Math.max(price, min ?? price));
            }}
          />
        ))}
      </div>
    </section>
  );
}

// ── 1a: categories and price drops on the Yene Store home ────

/** Seven categories and "All" make two rows of four. */
const ON_HOME = 7;

export function HomeFind({ nav }: { nav: Nav }) {
  const f = tf();
  const home = useKeptLoad("find:home", () => api<FindHome>("/find/home"));
  const d = home.data;
  // The home has enough to show without them.
  if (!d) return home.error ? null : <div className="cats-wait" aria-hidden />;
  const cats = d.categories.slice(0, ON_HOME);
  return (
    <>
      {cats.length > 0 && (
        <div className="cats">
          {cats.map((c) => (
            <button
              key={c.key}
              onClick={() => nav.go({ name: "marketSearch", look: writeLook({ tags: [`cat:${c.key}`] }) })}
            >
              <span>
                {c.photo ? (
                  <img src={c.photo} alt="" loading="lazy" />
                ) : (
                  <Icon name={c.icon} size={30} stroke={1.5} />
                )}
              </span>
              {say(c.label)}
            </button>
          ))}
          <button onClick={() => nav.go({ name: "marketCategories" })}>
            <span className="all">
              <Icon name="grid" size={26} stroke={1.9} />
            </span>
            {f.all}
          </button>
        </div>
      )}
      {d.drops.length > 0 && (
        <section className="fd">
          <div className="sh">
            <b>{f.drops}</b>
            <button onClick={() => nav.go({ name: "marketSearch", look: writeLook({ sale: true }) })}>
              {f.seeAll}
            </button>
          </div>
          <CardsRow items={d.drops} nav={nav} />
        </section>
      )}
    </>
  );
}

/** "All": every category that has items. */
export function CategoriesView({ nav }: { nav: Nav }) {
  const f = tf();
  const home = useKeptLoad("find:home", () => api<FindHome>("/find/home"));
  const d = home.data;
  if (home.error && !d) return <Failed text={home.error} retry={home.reload} />;
  if (!d) return <Loading />;
  return (
    <div className="app plain find">
      <PageTitle text={f.categories} />
      <div className="fd-list">
        {d.categories.map((c) => (
          <div className="sg p" key={c.key}>
            <button
              className="sg-main"
              onClick={() => nav.go({ name: "marketSearch", look: writeLook({ tags: [`cat:${c.key}`] }) })}
            >
              <div className="ph">
                {c.photo ? (
                  <img src={c.photo} alt="" loading="lazy" />
                ) : (
                  <Icon name={c.icon} size={24} stroke={1.6} />
                )}
              </div>
              <span>{say(c.label)}</span>
              <em>{c.items.toLocaleString("en-US")}</em>
              <Chev />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

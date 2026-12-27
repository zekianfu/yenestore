import { useState } from "react";
import type { Nav } from "../App";
import { api, type ForYouItem, type ForYouList, type ForYouReason, type Me } from "../lib/api";
import { t } from "../lib/i18n";
import { useLoad, useOffFeatures } from "../lib/load";
import { haptic, hapticNotify } from "../lib/telegram";
import { Toggle } from "./BillingViews";
import { Failed, Loading, Notice, PageTitle } from "./common";
import { ItemCard, MarketTabBar } from "./MarketViews";

/**
 * For you, as design-renders-2026-12-25/foryou.png draws it: the row on the Yene Store home (F1),
 * See all (F2), "Why you see this" (F3) and the Settings part (F4). Items come from the server,
 * best match first; nothing here is ever shown to shops.
 */

function whyText(
  w: ReturnType<typeof t>,
  why: ForYouReason,
  list: Pick<ForYouList, "personalised" | "paused">,
): string {
  if (list.paused) return w.whyPaused;
  if (!list.personalised) return w.whyOff;
  switch (why.kind) {
    case "viewed":
      return w.whyViewed(why.term, why.times);
    case "searched":
      return w.whySearched(why.words);
    case "follow":
      return w.whyFollow(why.shop);
    case "ordered":
      return w.whyOrdered(why.shop);
    case "shop":
      return w.whyShop(why.shop);
    default:
      return w.whyPopular;
  }
}

/** F3: why this item, "Not interested", "Show fewer from …", and a way to Settings. */
function WhySheet({
  item,
  list,
  nav,
  onClose,
  onHidden,
}: {
  item: ForYouItem;
  list: ForYouList;
  nav: Nav;
  onClose: () => void;
  onHidden: (kind: "item" | "shop") => void;
}) {
  const w = t();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hide = async (kind: "item" | "shop") => {
    setBusy(true);
    setError(null);
    try {
      await api("/market/foryou/hide", {
        method: "POST",
        body: { kind, shop: item.shop.code, ...(kind === "item" ? { item: item.publicId } : {}) },
      });
      hapticNotify("success");
      onHidden(kind);
    } catch (err) {
      hapticNotify("error");
      setError(err instanceof Error ? err.message : w.tryAgain);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div
        className="sheet follow-sheet"
        role="dialog"
        aria-label={w.whyTitle}
        onClick={(e) => e.stopPropagation()}
      >
        <i className="grab" />
        <h2>
          {w.whyTitle}
          <small>{whyText(w, item.why, list)}</small>
        </h2>
        {error && <Notice text={error} error />}
        {list.personalised && (
          <div className="g">
            <button className="it" disabled={busy} onClick={() => void hide("item")}>
              <span>{w.notInterested}</span>
            </button>
            <button className="it" disabled={busy} onClick={() => void hide("shop")}>
              <span>{w.showFewerFrom(item.shop.name)}</span>
            </button>
          </div>
        )}
        <div className="g">
          <button
            className="it"
            onClick={() => {
              onClose();
              nav.go({ name: "settings" });
            }}
          >
            <span>{w.forYouSettings}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/** The two-column grid of For you cards, each with a "•••" for "Why you see this". */
function ForYouGrid({ list, nav, limit }: { list: ForYouList; nav: Nav; limit?: number }) {
  const w = t();
  const [open, setOpen] = useState<ForYouItem | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // What was hidden here stays hidden when the list reloads; the server forgets nothing it stored.
  const [hiddenItems, setHiddenItems] = useState<ReadonlySet<string>>(new Set());
  const [hiddenShops, setHiddenShops] = useState<ReadonlySet<string>>(new Set());
  const keyOf = (i: ForYouItem) => `${i.shop.code}/${i.publicId}`;
  const shown = list.items
    .filter((i) => !hiddenItems.has(keyOf(i)) && !hiddenShops.has(i.shop.code))
    .slice(0, limit ?? list.items.length);
  if (shown.length === 0 && !note) return null;
  return (
    <>
      {note && <Notice text={note} />}
      <div className="grid">
        {shown.map((p) => (
          <div className="fy-card" key={keyOf(p)}>
            <ItemCard p={p} nav={nav} />
            <button
              className="fy-more"
              aria-label={w.whyTitle}
              onClick={() => {
                haptic();
                setOpen(p);
              }}
            >
              •••
            </button>
          </div>
        ))}
      </div>
      {open && (
        <WhySheet
          item={open}
          list={list}
          nav={nav}
          onClose={() => setOpen(null)}
          onHidden={(kind) => {
            if (kind === "item") setHiddenItems(new Set([...hiddenItems, keyOf(open)]));
            else setHiddenShops(new Set([...hiddenShops, open.shop.code]));
            setNote(w.lessLikeThis);
            setOpen(null);
          }}
        />
      )}
    </>
  );
}

/** F1: the For you row on the Yene Store home. The server sends a few spare, so four stay. */
export function ForYouRow({ list, nav }: { list: ForYouList; nav: Nav }) {
  const w = t();
  if (list.items.length === 0) return null;
  return (
    <>
      <div className="sh">
        <b>{list.personalised ? w.forYou : w.popularNow}</b>
        <button onClick={() => nav.go({ name: "forYou" })}>{w.seeAll}</button>
      </div>
      {list.personalised && (
        <p className="fy-why">
          {w.because(list.because?.term ?? null, list.because?.follow ?? null, !!list.because?.searched)}
        </p>
      )}
      <ForYouGrid list={list} nav={nav} limit={4} />
    </>
  );
}

/** F2: the whole For you list. */
export function ForYouView({ nav }: { nav: Nav }) {
  const w = t();
  const page = useLoad(() => api<ForYouList>("/market/foryou"), []);
  const list = page.data;
  return (
    <div className="app plain">
      <PageTitle text={list && !list.personalised ? w.popularNow : w.forYou} />
      {page.error && !list ? (
        <Failed text={page.error} retry={page.reload} />
      ) : !list ? (
        <Loading />
      ) : (
        <>
          <p className="fy-why">
            {list.paused ? w.whyPaused : list.personalised ? w.forYouLead : w.popularLead}
          </p>
          {list.items.length === 0 ? (
            <p className="empty">{w.noListingsYet}</p>
          ) : (
            <ForYouGrid list={list} nav={nav} />
          )}
        </>
      )}
      <MarketTabBar active="market" nav={nav} />
    </div>
  );
}

/** F4: the For you part of Settings. */
export function ForYouSettings({ me, setMe }: { me: Me; setMe: (m: Me) => void }) {
  const w = t();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const paused = useOffFeatures().has("foryou");
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      setError(err instanceof Error ? err.message : w.tryAgain);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="gl">{w.forYou}</div>
      <div className="g">
        <div className="it">
          <span>{w.personalisedForMe}</span>
          <Toggle
            on={me.personalised}
            label={w.personalisedForMe}
            disabled={busy}
            onChange={(on) =>
              void run(async () => {
                await api("/me/foryou", { method: "PUT", body: { personalised: on } });
                setMe({ ...me, personalised: on });
              })
            }
          />
        </div>
        {asking ? (
          <div className="it">
            <span>{w.clearHistoryQ}</span>
          </div>
        ) : (
          <button
            className="it danger"
            disabled={busy}
            onClick={() => {
              setDone(false);
              setAsking(true);
            }}
          >
            <span>{w.clearMyHistory}</span>
          </button>
        )}
      </div>
      {asking && (
        <p className="lead">
          <button
            className="linkb"
            style={{ color: "var(--red)" }}
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await api("/me/foryou/history", { method: "DELETE" });
                setAsking(false);
                setDone(true);
              })
            }
          >
            {busy ? w.loading : w.clearWord}
          </button>{" "}
          <button className="linkb grey" disabled={busy} onClick={() => setAsking(false)}>
            {w.cancel}
          </button>
        </p>
      )}
      {error && <Notice text={error} error />}
      {done && <Notice text={w.historyCleared} />}
      {paused && <Notice text={w.forYouPausedNote} />}
      <p className="foot">{me.personalised ? w.forYouExplain : w.forYouOffExplain}</p>
    </>
  );
}

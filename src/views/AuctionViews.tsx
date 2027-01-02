import { useEffect, useState, type ReactNode } from "react";
import type { Nav } from "../App";
import { Icon, ProductArt } from "../components/Icon";
import { api, ApiError, type Me } from "../lib/api";
import {
  bidChoices,
  depositFor,
  personColour,
  type AuctionCard,
  type AuctionFull,
  type AuctionPage,
  type BanRules,
  type BidRow,
  type MyAuction,
  type MyBan,
  type MyDeposit,
} from "../lib/auctions";
import { clockGap, countdown, leftWords, soonAt } from "../lib/clock";
import { t } from "../lib/i18n";
import { ta } from "../lib/i18n-auctions";
import { tdp } from "../lib/i18n-deposit";
import { initials } from "../lib/initials";
import { kindName, useKinds } from "../lib/kinds";
import { stepTime, useKeptLoad, useLoad, useRefresh } from "../lib/load";
import { amount, etb } from "../lib/money";
import { useNow } from "../lib/now";
import { useWherePhone } from "../lib/where-phone";
import { shareCard } from "../lib/share";
import { askToMessage, haptic, hapticNotify } from "../lib/telegram";
import { toSantim } from "../lib/variants";
import { Chev, Failed, ItemThumb, Loading, Notice, PageTitle, Toast } from "./common";
import { Switch } from "./DeliveryView";
import { DepositSheet } from "./DepositViews";
import { MarketTabBar, ShopLine } from "./MarketViews";
import { Ask, Row } from "./MoneyParts";
import type { ItemTalk } from "../lib/sell";
import { useWhere } from "../lib/where";
import { ItemQuestions } from "./QuestionViews";
import { PhoneRow, WherePart } from "./WherePart";

const says = (err: unknown) => (err instanceof Error ? err.message : t().errSomething);
/** The price shown for an auction: the highest bid, or where it starts. */
const priceOf = (a: Pick<AuctionCard, "priceSantim" | "firstSantim">) => a.priceSantim ?? a.firstSantim;
/** An auction that hasn't begun shows when it starts; the last hour is red. */
function TimeLeft({ a, now }: { a: Pick<AuctionCard, "startsAt" | "endsAt" | "status">; now: number }) {
  const left = Date.parse(a.endsAt) - now;
  const before = Date.parse(a.startsAt) - now;
  if (a.status !== "open" || left <= 0) return <span className="au-left">{ta().ended}</span>;
  if (before > 0) return <span className="au-left">{ta().starts(soonAt(a.startsAt, now))}</span>;
  return <span className={`au-left${left < 3600_000 ? " soon" : ""}`}>{countdown(left)}</span>;
}

export function PersonDot({ name, you }: { name: string; you?: boolean }) {
  return (
    <div className="tile av" style={{ background: you ? "var(--a)" : personColour(name) }}>
      {initials(name.replace(/•/g, ""))}
    </div>
  );
}

function AuctionTile({ a, now, nav }: { a: AuctionCard; now: number; nav: Nav }) {
  return (
    <button className="card" onClick={() => nav.go({ name: "auction", id: a.id })}>
      <div className="ph">
        <ProductArt src={a.photoUrl} type={a.shop.type} />
        <TimeLeft a={a} now={now} />
      </div>
      <div className="ct">{a.name}</div>
      <div className="pr">{etb(priceOf(a))}</div>
      <div className="cm">{a.bids ? ta().bids(a.bids) : ta().noBids}</div>
      <ShopLine shop={a.shop} />
    </button>
  );
}

/** A few that end soon, on the marketplace's first page. Nothing when there are none or it is off. */
export function AuctionsRow({ nav }: { nav: Nav }) {
  const a = ta();
  const now = useNow(1000);
  const list = useKeptLoad("auctions-home", () =>
    api<AuctionPage>("/auctions?tab=ending").then(
      (d) => ({ rows: d.auctions.slice(0, 8), gap: clockGap(d.now) }),
      () => null,
    ),
  );
  if (!list.data?.rows.length) return null;
  const at = now + list.data.gap;
  return (
    <>
      <div className="sh">
        <b>{a.auctions}</b>
        <button onClick={() => nav.go({ name: "auctions" })}>{a.seeAll}</button>
      </div>
      <div className="cards-x au-home">
        {list.data.rows
          .filter((x) => Date.parse(x.endsAt) > at)
          .map((x) => (
            <AuctionTile key={x.id} a={x} now={at} nav={nav} />
          ))}
      </div>
    </>
  );
}

/** Picture 7a: every auction running now. */
export function AuctionsView({ nav }: { nav: Nav }) {
  const a = ta();
  const w = t();
  const kinds = useKinds();
  const now = useNow(1000);
  const [tab, setTab] = useState<"ending" | "new">("ending");
  const [kind, setKind] = useState<string | null>(null);
  const [pages, setPages] = useState(1);
  const list = useLoad(async () => {
    const all: AuctionPage[] = [];
    for (let p = 0; p < pages; p++) {
      const d = await api<AuctionPage>(
        `/auctions?tab=${tab}&page=${p}${kind ? `&kind=${encodeURIComponent(kind)}` : ""}`,
      );
      all.push(d);
      if (!d.more) break;
    }
    const last = all.at(-1)!;
    const seen = new Map(all.flatMap((d) => d.auctions).map((x) => [x.id, x]));
    return { rows: [...seen.values()], more: last.more, kinds: last.kinds, gap: clockGap(last.now) };
  }, [tab, kind, pages]);
  useRefresh(list.reload, 20_000);
  const d = list.data;
  const at = now + (d?.gap ?? 0);
  const pick = (next: () => void) => {
    haptic("light");
    setPages(1);
    next();
  };
  return (
    <div className="app plain">
      <PageTitle text={a.auctions} />
      {list.error && !d ? (
        <Failed text={list.error} retry={list.reload} />
      ) : !d ? (
        <Loading />
      ) : (
        <>
          <div className="chips">
            <button
              className={`chip${tab === "ending" ? " s" : ""}`}
              aria-pressed={tab === "ending"}
              onClick={() => pick(() => setTab("ending"))}
            >
              {a.endingSoon}
            </button>
            <button
              className={`chip${tab === "new" ? " s" : ""}`}
              aria-pressed={tab === "new"}
              onClick={() => pick(() => setTab("new"))}
            >
              {a.newest}
            </button>
            {(d.kinds.length > 1 || kind) &&
              d.kinds.map((k) => (
                <button
                  key={k}
                  className={`chip${k === kind ? " s" : ""}`}
                  aria-pressed={k === kind}
                  onClick={() => pick(() => setKind(k === kind ? null : k))}
                >
                  {kindName(k, kinds)}
                </button>
              ))}
          </div>
          {d.rows.length === 0 ? (
            <p className="empty">{a.noAuctions}</p>
          ) : (
            <div className="grid">
              {d.rows.map((x) => (
                <AuctionTile key={x.id} a={x} now={at} nav={nav} />
              ))}
            </div>
          )}
          {d.more && (
            <div style={{ padding: "0 16px 22px" }}>
              <button className="pill grey" onClick={() => setPages(pages + 1)}>
                {w.showMore}
              </button>
            </div>
          )}
        </>
      )}
      <MarketTabBar active="market" nav={nav} />
    </div>
  );
}

/** Highest bid on the left, when it ends and the time left on the right. */
export function PricePanel({
  priceSantim,
  firstSantim,
  startsAt,
  endsAt,
  now,
}: {
  priceSantim: number | null;
  firstSantim: number;
  startsAt: string;
  endsAt: string;
  now: number;
}) {
  const a = ta();
  const early = Date.parse(startsAt) > now;
  const to = early ? startsAt : endsAt;
  return (
    <div className="au-hi">
      <span>
        <small>{priceSantim === null ? a.firstPrice : a.highestBid}</small>
        <b>{etb(priceSantim ?? firstSantim)}</b>
      </span>
      <span className="r">
        <small>{early ? a.starts(soonAt(to, now)) : a.ends(soonAt(to, now))}</small>
        <b>{countdown(Date.parse(to) - now)}</b>
      </span>
    </div>
  );
}

function BidRows({ rows }: { rows: BidRow[] }) {
  const a = ta();
  return rows.map((b) => (
    <Row
      key={b.id}
      left={<PersonDot name={b.name ?? a.you} you={b.name === null} />}
      label={b.name ?? a.you}
      sub={stepTime(b.at)}
      value={amount(b.amountSantim)}
    />
  ));
}

/** Pictures 7b and 7c: one auction, and bidding on it. */
export function AuctionView({
  id,
  me,
  setMe,
  nav,
}: {
  id: string;
  me: Me;
  setMe: (m: Me) => void;
  nav: Nav;
}) {
  const a = ta();
  const w = t();
  const [first, setFirst] = useState(true);
  const page = useLoad(async () => {
    const d = await api<AuctionFull>(`/auctions/${id}${first ? "?open=1" : ""}`);
    setFirst(false);
    return { ...d, gap: clockGap(d.now) };
  }, [id]);
  const rules = useLoad(() => api<{ bans: MyBan[]; rules: BanRules }>("/me/bans").catch(() => null), []);
  const now = useNow(1000) + (page.data?.gap ?? 0);
  const left = page.data ? Date.parse(page.data.endsAt) - now : 0;
  // Close to the end everyone is watching the price; before that it changes slowly.
  const running = page.data?.status === "open" || page.data?.status === "checking";
  const [sheet, setSheet] = useState<null | "bid" | "buy" | "all" | "deposit">(null);
  // The bid they were making when a deposit was missing.
  const [want, setWant] = useState<number | null>(null);
  const { reload } = page;
  useRefresh(() => running && reload(), left < 5 * 60_000 ? 3_000 : 10_000);
  const [toast, setToast] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const d = page.data;
  if (!d)
    return (
      <div className="app plain">
        <Loading />
      </div>
    );
  const set = (x: AuctionFull) => page.setData({ ...x, gap: clockGap(x.now) });
  const open = d.status === "open" && left > 0;
  const begun = Date.parse(d.startsAt) <= now;
  const canBid = open && begun && !d.own && d.shop.open;
  const ban = rules.data?.bans.find((b) => b.areas.includes("auction"));
  /** Opens the deposit sheet when their deposit doesn't cover this much; true when it did. */
  const needsDeposit = (santim: number) => {
    if (!d.deposit || santim <= d.deposit.upToSantim) return false;
    setError(null);
    setWant(santim);
    setSheet("deposit");
    return true;
  };
  const act = async (run: () => Promise<AuctionFull>, done?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      set(await run());
      hapticNotify("success");
      setSheet(null);
      done?.();
    } catch (err) {
      hapticNotify("error");
      setError(says(err));
      page.reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app plain" style={{ paddingBottom: 130 }}>
      <PageTitle text={d.shop.name} />
      <div className="photos-wrap">
        <div className="photos">
          {(d.item.photos.length ? d.item.photos : [null]).map((src, i) => (
            <div key={i} className="hero" style={{ width: "100%" }}>
              <ProductArt src={src} type={d.shop.type} size={120} />
            </div>
          ))}
        </div>
        {open && (
          <button
            className="sharebtn over"
            aria-label={w.share}
            onClick={() => void shareCard({ kind: "auction", id: d.id }, d.link, a.shareIt(d.item.name))}
          >
            <Icon name="share" size={19} />
          </button>
        )}
      </div>
      <div className="dt">
        <h1>{d.item.name}</h1>
      </div>
      {error && !sheet && <Notice text={error} error />}
      {ban && canBid && (
        <Notice
          error
          text={`${a.area.auction}: ${ban.until ? a.until(soonAt(ban.until, now)) : a.forEver}. ${ban.note ?? ""}`}
        />
      )}

      {d.mine.won ? (
        <Won d={d} nav={nav} now={now} />
      ) : open ? (
        <PricePanel {...d} now={now} />
      ) : (
        <div className="au-win">
          <b>
            {d.soldSantim !== null
              ? a.soldFor(etb(d.soldSantim))
              : d.status === "stopped"
                ? a.stopped
                : d.status === "unsold" || d.status === "lapsed"
                  ? a.notSold
                  : a.ended}
          </b>
          {(d.status === "checking" || d.status === "open") && <span>{a.checking}</span>}
          {d.stopReason && <span>{a.ownWords(d.stopReason)}</span>}
        </div>
      )}
      {open && d.mine.leading && (
        <p className="au-note ok">
          {d.mine.maxSantim ? a.youLeadLimit(etb(d.mine.maxSantim)) : a.youLead}
          {d.mine.maxSantim && (
            <button
              className="linkb"
              disabled={busy}
              onClick={() => void act(() => api<AuctionFull>(`/auctions/${id}/limit`, { method: "DELETE" }))}
            >
              {a.stopLimit}
            </button>
          )}
        </p>
      )}
      {open && !d.mine.leading && d.mine.topSantim !== null && <p className="au-note no">{a.passed}</p>}
      {open && d.deposit && d.deposit.waitingSantim > 0 && (
        <p className="au-note">{tdp().checking(etb(d.deposit.waitingSantim))}</p>
      )}
      {open && d.bids > 0 && !d.reserveMet && <p className="au-note">{a.reserveNot}</p>}

      {d.bids > 0 && (
        <>
          <div className="sh">
            <b>{a.bids(d.bids)}</b>
            {d.bids > d.lastBids.length && <button onClick={() => setSheet("all")}>{a.seeAll}</button>}
          </div>
          <div className="g">
            <BidRows rows={d.lastBids} />
          </div>
        </>
      )}
      {open && <p className="foot">{a.lastMinutes}</p>}
      {d.own && open && <p className="foot">{a.ownShop}</p>}
      {open && !d.shop.open && <p className="foot">{a.closed}</p>}
      {d.item.description && <p className="desc">{d.item.description}</p>}
      {!d.own && !d.asks && <AskShop d={d} nav={nav} />}
      <div className="g">
        <Row
          icon="shop"
          colour="#2a78c0"
          label={d.shop.name}
          onClick={() => nav.go({ name: "shop", code: d.shop.code })}
        />
      </div>

      {canBid && !ban && (
        <div className="bar">
          {d.buyNowSantim !== null && (
            <button
              className="pill grey"
              onClick={() => {
                if (!needsDeposit(d.buyNowSantim!)) setSheet("buy");
              }}
            >
              {a.buyNow(amount(d.buyNowSantim))}
            </button>
          )}
          <button
            className="pill blue"
            onClick={() => {
              haptic("medium");
              setError(null);
              if (d.mine.leading || !needsDeposit(d.nextSantim)) setSheet("bid");
            }}
          >
            {d.mine.leading ? a.raise : a.bid(amount(d.nextSantim))}
          </button>
        </div>
      )}
      {sheet === "bid" && canBid && (
        <BidSheet
          key={d.mine.leading ? "limit" : "bid"}
          d={d}
          me={me}
          setMe={setMe}
          rules={rules.data?.rules ?? null}
          busy={busy}
          error={error}
          onClose={() => setSheet(null)}
          onDeposit={needsDeposit}
          onBid={(body) =>
            act(
              () => api<AuctionFull>(`/auctions/${id}/bids`, { body }),
              () => setToast(a.youLead),
            )
          }
        />
      )}
      {sheet === "buy" && d.buyNowSantim !== null && canBid && (
        <Ask
          text={a.buyNowAsk(etb(d.buyNowSantim))}
          yes={a.yesBuy}
          no={a.notNow}
          busy={busy}
          onYes={() => void act(() => api<AuctionFull>(`/auctions/${id}/buy`, { body: {} }))}
          onNo={() => setSheet(null)}
        />
      )}
      {sheet === "deposit" && d.deposit && canBid && (
        <DepositSheet
          me={me}
          setMe={setMe}
          pct={d.deposit.pct}
          hasSantim={d.deposit.hasSantim}
          waitingSantim={d.deposit.waitingSantim}
          startSantim={want}
          onClose={() => setSheet(null)}
          onPay={(p) => nav.go({ name: "depositPay", ...p, auctionId: d.id })}
        />
      )}
      {sheet === "all" && <AllBids id={id} onClose={() => setSheet(null)} />}
      {toast && <Toast text={toast} onDone={() => setToast("")} />}
    </div>
  );
}

/** The same question as on the item's own page. Nothing when it can't be asked about. */
function AskShop({ d, nav }: { d: AuctionFull; nav: Nav }) {
  const { publicId, name, photos } = d.item;
  const talk = useLoad(
    () => api<ItemTalk>(`/shops/${d.shop.code}/products/${publicId}/talk`).catch(() => null),
    [d.shop.code, publicId],
  ).data;
  if (!talk) return null;
  const about = {
    kind: "item" as const,
    id: publicId,
    shop: d.shop.code,
    name,
    photo: photos[0] ?? null,
    who: d.shop.name,
  };
  return <ItemQuestions talk={talk} about={about} nav={nav} />;
}

function Won({ d, nav, now }: { d: AuctionFull; nav: Nav; now: number }) {
  const a = ta();
  return (
    <>
      <div className="au-win">
        <div className="tile" style={{ background: "#34c759" }}>
          <Icon name="trophy" size={32} />
        </div>
        <b>{a.youWon}</b>
        <span>{d.soldSantim !== null && etb(d.soldSantim)}</span>
        {d.status === "won" && d.mine.winUntil && <span>{a.finishBy(soonAt(d.mine.winUntil, now))}</span>}
        {d.status === "sold" && d.asks && <span>{a.sentToShop}</span>}
      </div>
      {d.status === "won" ? (
        <div style={{ padding: "0 16px 20px" }}>
          <button className="pill blue" onClick={() => nav.go({ name: "auctionFinish", id: d.id })}>
            {a.finish}
          </button>
        </div>
      ) : (
        d.mine.orderId && (
          <div style={{ padding: "0 16px 20px" }}>
            <button
              className="pill grey"
              onClick={() => nav.go({ name: "order", code: d.shop.code, id: d.mine.orderId! })}
            >
              {a.seeOrder}
            </button>
          </div>
        )
      )}
    </>
  );
}

function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet au-sheet" role="dialog" aria-label={label} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

function AllBids({ id, onClose }: { id: string; onClose: () => void }) {
  const a = ta();
  const list = useLoad(() => api<{ bids: BidRow[] }>(`/auctions/${id}/bids`), [id]);
  return (
    <Sheet label={a.bids(list.data?.bids.length ?? 0)} onClose={onClose}>
      {list.error ? (
        <Failed text={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading />
      ) : (
        <div className="g">
          <BidRows rows={list.data.bids} />
        </div>
      )}
    </Sheet>
  );
}

function BidSheet({
  d,
  me,
  setMe,
  rules,
  busy,
  error,
  onBid,
  onDeposit,
  onClose,
}: {
  d: AuctionFull;
  me: Me;
  setMe: (m: Me) => void;
  rules: BanRules | null;
  busy: boolean;
  error: string | null;
  onBid: (body: { amountSantim: number; maxSantim: number | null; sure: boolean }) => Promise<void>;
  /** Goes to the deposit when this much isn't covered yet. */
  onDeposit: (santim: number) => boolean;
  onClose: () => void;
}) {
  const a = ta();
  const where = useWherePhone(me, setMe);
  // Already the highest: only the secret limit is left to change.
  const leading = d.mine.leading;
  // The amount they chose stays theirs while the page follows the auction.
  const [pick, setPick] = useState(d.nextSantim);
  const passed = pick < d.nextSantim;
  const usual = bidChoices(d);
  const choices = passed || usual.includes(pick) ? usual : [pick, ...usual.slice(0, 2)].sort((x, y) => x - y);
  const [other, setOther] = useState<string | null>(null);
  const [auto, setAuto] = useState(leading || d.mine.maxSantim !== null);
  const [most, setMost] = useState(
    d.mine.maxSantim && d.mine.maxSantim >= d.nextSantim ? String(d.mine.maxSantim / 100) : "",
  );
  const [sure, setSure] = useState<number | null>(null);
  const typed = other === null ? null : toSantim(other);
  const bid = leading ? d.priceSantim! : (typed ?? pick);
  const max = auto ? toSantim(most) : null;
  const whole = (v: number | null) => v !== null && v % 100 === 0;
  const ok =
    Boolean(me.phone) &&
    (leading || (other === null ? !passed : whole(typed) && typed! >= d.nextSantim)) &&
    (!auto || (whole(max) && max! >= bid)) &&
    (!leading || auto);
  const needs = Math.max(bid, max ?? 0);
  const short = d.deposit && ok && needs > d.deposit.upToSantim ? needs : null;
  const send = async (certain: boolean) => {
    if (!certain && !leading && bid >= d.nextSantim * 5) return setSure(bid);
    setSure(null);
    // Once, so the bot can say when someone bids more.
    if (!me.canMessage && (await askToMessage())) setMe({ ...me, canMessage: true });
    await onBid({ amountSantim: bid, maxSantim: max, sure: certain });
  };
  return (
    <Sheet label={a.yourBid} onClose={onClose}>
      <div className="au-big">
        <b>{leading ? a.raise : a.yourBid}</b>
        <span>
          {d.priceSantim === null ? a.startsAt(etb(d.firstSantim)) : a.highestNow(etb(d.priceSantim))}
        </span>
      </div>
      {error && <Notice text={error} error />}
      {sure !== null ? (
        <>
          <Notice text={a.sure(etb(sure))} error />
          <div className="au-two">
            <button className="pill grey" onClick={() => setSure(null)}>
              {a.change}
            </button>
            <button className="pill blue" disabled={busy || !ok} onClick={() => void send(true)}>
              {a.yesBid}
            </button>
          </div>
        </>
      ) : (
        <>
          {!leading && (
            <div className="au-am">
              {choices.map((v, i) => (
                <button
                  key={i}
                  className={other === null && v === pick ? "s" : ""}
                  aria-pressed={other === null && v === pick}
                  onClick={() => {
                    haptic("light");
                    setPick(v);
                    setOther(null);
                  }}
                >
                  {amount(v)}
                </button>
              ))}
            </div>
          )}
          {!leading && other === null && passed && <p className="au-note no">{a.pickAgain}</p>}
          <div className="g">
            {!leading && (
              <label className="it">
                <span>{a.otherAmount}</span>
                <input
                  className="au-in"
                  inputMode="numeric"
                  value={other ?? ""}
                  placeholder={amount(d.nextSantim)}
                  maxLength={12}
                  onChange={(e) =>
                    setOther(e.target.value.trim() === "" ? null : e.target.value.replace(/[^\d,]/g, ""))
                  }
                />
              </label>
            )}
            {!leading && (
              <div className="it tall">
                <span>
                  {a.bidForMe}
                  <small className="sub">{a.bidForMeNote(amount(d.stepSantim))}</small>
                </span>
                <Switch on={auto} label={a.bidForMe} onChange={setAuto} />
              </div>
            )}
            {auto && (
              <label className="it tall">
                <span>
                  {a.most}
                  <small className="sub">{a.mostNote}</small>
                </span>
                <input
                  className="au-in"
                  inputMode="numeric"
                  value={most}
                  placeholder={amount(bid + 4 * d.stepSantim)}
                  maxLength={12}
                  onChange={(e) => setMost(e.target.value.replace(/[^\d,]/g, ""))}
                />
              </label>
            )}
            {!me.phone && <PhoneRow f={where} />}
          </div>
          {where.error && <Notice text={where.error} error />}
          {short !== null && (
            <p className="au-note">
              {tdp().needMore(etb(depositFor(short, d.deposit!.pct) - d.deposit!.hasSantim))}
            </p>
          )}
          <div className="au-safe">
            <b>{a.promise}</b>
            {rules && a.promiseNote(rules.noBuyTimes, a.days(rules.noBuyDays))}
          </div>
          <div style={{ padding: "0 16px" }}>
            <button
              className="pill blue"
              disabled={!ok || busy}
              onClick={() => (short !== null ? onDeposit(short) : void send(false))}
            >
              {busy ? t().loading : short !== null ? tdp().title : leading ? a.saveLimit : a.bid(etb(bid))}
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}

/** The winner says where it goes; the price is the one they won with. */
export function AuctionFinishView({
  id,
  me,
  setMe,
  nav,
}: {
  id: string;
  me: Me;
  setMe: (m: Me) => void;
  nav: Nav;
}) {
  const page = useLoad(() => api<AuctionFull>(`/auctions/${id}`), [id]);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  if (!page.data) return <Loading />;
  if (!page.data.mine.won) return <Failed text={ta().ended} retry={page.reload} />;
  return <FinishForm d={page.data} me={me} setMe={setMe} nav={nav} />;
}

function FinishForm({ d, me, setMe, nav }: { d: AuctionFull; me: Me; setMe: (m: Me) => void; nav: Nav }) {
  const a = ta();
  const w = t();
  const price = d.soldSantim ?? 0;
  const where = useWhere(d.shop.code, me, setMe, price);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Already done (opened again from the bot's message): straight to the order.
  const { orderId } = d.mine;
  const code = d.shop.code;
  useEffect(() => {
    if (orderId) nav.replace({ name: "order", code, id: orderId });
  }, [orderId, code, nav]);
  if (where.error && !where.page) return <Failed text={where.error} retry={where.reload} />;
  if (!where.page) return <Loading />;
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<AuctionFull>(`/auctions/${d.id}/finish`, {
        body: { order: d.asks ? null : { ...where.place, deliveryFeeSantim: where.fee } },
      });
      hapticNotify("success");
      if (r.mine.orderId) nav.replace({ name: "order", code: d.shop.code, id: r.mine.orderId, fresh: true });
      else nav.replace({ name: "auction", id: d.id });
    } catch (err) {
      hapticNotify("error");
      if (err instanceof ApiError && err.code === "delivery_changed") where.reload();
      setError(says(err));
      setBusy(false);
    }
  };
  return (
    <div className="app" style={{ paddingBottom: 130 }}>
      <PageTitle text={a.youWon} />
      {(error ?? where.phoneError) && <Notice text={(error ?? where.phoneError)!} error />}
      <div className="g">
        <div className="ci">
          <ItemThumb src={d.item.photos[0]} type={d.shop.type} />
          <div className="m">
            <div className="n">{d.item.name}</div>
            <div className="v">{d.shop.name}</div>
          </div>
          <b>{etb(price)}</b>
        </div>
      </div>
      {d.asks ? (
        <>
          <div className="g">
            <PhoneRow f={where.form} />
          </div>
          <p className="foot">{a.askShopNote}</p>
        </>
      ) : (
        <>
          <WherePart where={where} />
          <div className="g">
            <div className="it kv">
              <span>{w.payment}</span>
              <em>{w.cashOnDelivery}</em>
            </div>
            <div className="it kv sum">
              <span>{w.total}</span>
              <em>{etb(price + where.fee)}</em>
            </div>
          </div>
        </>
      )}
      <div className="bar">
        <button
          className="pill blue"
          disabled={busy || (d.asks ? !me.phone : !where.ready)}
          onClick={() => void send()}
        >
          {busy ? w.loading : d.asks ? a.sendToShop : a.finish}
        </button>
      </div>
    </div>
  );
}

/** Picture 7e: what they lead, and what they won. */
export function MyBidsView({ nav }: { nav: Nav }) {
  const a = ta();
  const now = useNow(30_000);
  const list = useLoad(async () => {
    const d = await api<{ auctions: MyAuction[]; now: string }>("/auctions/mine");
    return { ...d, gap: clockGap(d.now) };
  }, []);
  useRefresh(list.reload, 20_000);
  const deposit = useLoad(() => api<MyDeposit>("/deposit").catch(() => null), []);
  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;
  if (!list.data) return <Loading />;
  const at = now + list.data.gap;
  const won = list.data.auctions.filter((x) => x.status === "won" && x.won);
  const running = list.data.auctions.filter((x) => x.status === "open");
  const over = list.data.auctions.filter((x) => !won.includes(x) && !running.includes(x));
  const row = (x: MyAuction, line: string, right: ReactNode) => (
    <button className="ci" key={x.id} onClick={() => nav.go({ name: "auction", id: x.id })}>
      <ItemThumb src={x.photoUrl} type={x.shop.type} />
      <div className="m">
        <div className="n">{x.name}</div>
        <div className="v">{line}</div>
      </div>
      {right}
    </button>
  );
  const mine = (x: MyAuction) => amount(x.topSantim ?? 0);
  return (
    <div className="app">
      <PageTitle text={a.myBids} />
      {deposit.data && (deposit.data.pct > 0 || deposit.data.balanceSantim > 0) && (
        <div className="g">
          <Row
            icon="cash"
            colour="#ff9500"
            label={tdp().mine}
            value={etb(deposit.data.balanceSantim)}
            onClick={() => nav.go({ name: "myDeposit" })}
          />
        </div>
      )}
      {list.data.auctions.length === 0 && (
        <>
          <p className="empty">{a.noMyBids}</p>
          <div style={{ padding: "0 16px" }}>
            <button className="pill grey" onClick={() => nav.go({ name: "auctions" })}>
              {a.auctions}
            </button>
          </div>
        </>
      )}
      {won.length > 0 && (
        <div className="g">
          {won.map((x) =>
            row(x, a.wonLine(etb(x.soldSantim ?? 0)), <span className="au-tag go">{a.finishShort}</span>),
          )}
        </div>
      )}
      {running.length > 0 && (
        <>
          <div className="gl">{a.running}</div>
          <div className="g">
            {running.map((x) =>
              x.leading
                ? row(
                    x,
                    a.yoursLeft(mine(x), a.timeLeft(leftWords(Date.parse(x.endsAt) - at))),
                    <span className="au-tag ok">{a.highest}</span>,
                  )
                : row(
                    x,
                    a.yoursNow(mine(x), amount(priceOf(x))),
                    <span className="au-tag no">{a.bidMore}</span>,
                  ),
            )}
          </div>
        </>
      )}
      {over.length > 0 && (
        <>
          <div className="gl">{a.ended}</div>
          <div className="g">
            {over.map((x) =>
              row(
                x,
                x.won
                  ? a.wonLine(etb(x.soldSantim ?? 0))
                  : x.soldSantim !== null
                    ? a.soldYours(amount(x.soldSantim), mine(x))
                    : x.status === "stopped"
                      ? a.stopped
                      : x.status === "checking"
                        ? a.state.checking!
                        : a.notSold,
                <Chev />,
              ),
            )}
          </div>
        </>
      )}
    </div>
  );
}

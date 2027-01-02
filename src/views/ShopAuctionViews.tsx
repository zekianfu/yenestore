import { useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { api } from "../lib/api";
import type { AuctionCard, ShopAuctionFull, ShopAuctions } from "../lib/auctions";
import { usePostPlaces } from "../lib/channels";
import { clockGap, countdown, soonAt } from "../lib/clock";
import { t } from "../lib/i18n";
import { ta } from "../lib/i18n-auctions";
import { tdp } from "../lib/i18n-deposit";
import { stepTime, useLoad, useRefresh } from "../lib/load";
import { amount, etb } from "../lib/money";
import { useNow } from "../lib/now";
import type { StockData, StockItem } from "../lib/owner";
import { fromBox, toBox } from "../lib/shop-page";
import { hapticNotify } from "../lib/telegram";
import { toSantim } from "../lib/variants";
import { PersonDot, PricePanel } from "./AuctionViews";
import { ChannelRows } from "./ChannelViews";
import { Chev, Fab, Failed, ItemThumb, Loading, NeedLetters, Notice, PageTitle } from "./common";
import { uploadDealReceipt } from "../lib/photo";
import { useReceipt } from "../lib/receipt";
import { HostStep } from "./DepositViews";
import { Ask, Row } from "./MoneyParts";

const says = (err: unknown) => (err instanceof Error ? err.message : t().errSomething);

/** A paid tool the shop's plan doesn't have: what it does, and where the plans are. */
export function PlanLocked({
  title,
  text,
  plan,
  code,
  nav,
  owner,
}: {
  title: string;
  text: string;
  plan: string;
  code: string;
  nav: Nav;
  owner: boolean;
}) {
  return (
    <>
      <div className="au-win">
        <b>{title}</b>
        <span>{text}</span>
      </div>
      <p className="foot" style={{ textAlign: "center" }}>
        {plan}
      </p>
      {owner && (
        <div style={{ padding: "6px 16px 0" }}>
          <button className="pill blue" onClick={() => nav.go({ name: "manageBilling", code })}>
            {ta().seePlans}
          </button>
        </div>
      )}
    </>
  );
}

/** The shop's auctions: what needs the owner first, then what runs, then what is over. */
export function ShopAuctionsView({
  code,
  nav,
  role,
}: {
  code: string;
  nav: Nav;
  role: "owner" | "manager" | "staff";
}) {
  const a = ta();
  const now = useNow(1000);
  const page = useLoad(async () => {
    const d = await api<ShopAuctions>(`/manage/${code}/auctions`);
    return { ...d, gap: clockGap(d.now) };
  }, [code]);
  useRefresh(page.reload, 20_000);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const d = page.data;
  if (!d) return <Loading />;
  const at = now + d.gap;
  const waiting = d.auctions.filter((x) => ["paying", "lapsed", "won", "checking"].includes(x.status));
  const running = d.auctions.filter((x) => x.status === "open");
  const over = d.auctions.filter((x) => !waiting.includes(x) && !running.includes(x));
  const line = (x: AuctionCard) => {
    if (x.status !== "open")
      return [a.state[x.status], x.priceSantim !== null ? etb(x.priceSantim) : null]
        .filter(Boolean)
        .join(" · ");
    const left = Date.parse(x.endsAt) - at;
    return [
      etb(x.priceSantim ?? x.firstSantim),
      x.bids ? a.bids(x.bids) : a.noBids,
      Date.parse(x.startsAt) > at ? a.starts(soonAt(x.startsAt, at)) : countdown(left),
    ].join(" · ");
  };
  const list = (rows: AuctionCard[]) => (
    <div className="g">
      {rows.map((x) => (
        <button
          className="ci"
          key={x.id}
          onClick={() => nav.go({ name: "manageAuction", code, id: x.number })}
        >
          <ItemThumb src={x.photoUrl} type={x.shop.type} />
          <div className="m">
            <div className="n">{x.name}</div>
            <div className="v">{line(x)}</div>
          </div>
          <Chev />
        </button>
      ))}
    </div>
  );
  const first = d.auctions.length === 0;
  return (
    <div className="app own">
      <PageTitle text={a.auctions} />
      {!d.on && <Notice text={a.off} />}
      {first && (
        <div className="au-win">
          <b>{a.firstTime}</b>
          <span>{a.firstTimeNote}</span>
        </div>
      )}
      {waiting.length > 0 && list(waiting)}
      {running.length > 0 && (
        <>
          <div className="gl">{a.running}</div>
          {list(running)}
        </>
      )}
      {over.length > 0 && (
        <>
          <div className="gl">{a.ended}</div>
          {list(over)}
        </>
      )}
      {d.on && role !== "staff" && (
        <Fab label={a.newAuction} onClick={() => nav.go({ name: "manageAuctionNew", code })} />
      )}
    </div>
  );
}

const fullName = (i: StockItem) => [i.name, ...i.options].join(" · ");

/** One of the shop's items that can be sold now. */
export function PickItem({
  items,
  onPick,
  line,
}: {
  items: StockItem[];
  onPick: (i: StockItem) => void;
  line: (i: StockItem) => string;
}) {
  const [q, setQ] = useState("");
  const [many, setMany] = useState(60);
  const w = t();
  const list = items.filter((i) => fullName(i).toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      {items.length > 12 && (
        <label className="search">
          <Icon name="search" size={17} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={w.search}
            aria-label={w.search}
            maxLength={60}
          />
        </label>
      )}
      {list.length === 0 ? (
        <p className="empty">{items.length ? w.noResults : ta().noItems}</p>
      ) : (
        <div className="g">
          {list.slice(0, many).map((i) => (
            <button className="ci" key={i.variantId} onClick={() => onPick(i)}>
              <ItemThumb src={i.photo} />
              <div className="m">
                <div className="n">{fullName(i)}</div>
                <div className="v">{line(i)}</div>
              </div>
              <Chev />
            </button>
          ))}
          {list.length > many && (
            <button className="it" onClick={() => setMany(many + 60)}>
              <span className="a-ink">{w.showMore}</span>
            </button>
          )}
        </div>
      )}
    </>
  );
}

/** Tomorrow at 20:00 in Addis Ababa: an end people are awake for. */
const usualEnd = () => {
  const day = new Date(Date.now() + 86_400_000).toLocaleDateString("en-CA", {
    timeZone: "Africa/Addis_Ababa",
  });
  return `${day}T20:00`;
};

/** What "Start again" fills in. */
export interface AuctionStart {
  variantId: number;
  first: number;
  step: number;
  reserve: number | null;
  buyNow: number | null;
}

/** Picture 8a. */
export function NewAuctionView({
  code,
  nav,
  again,
  productId,
}: {
  code: string;
  nav: Nav;
  again?: AuctionStart;
  /** Opened from one item: only its versions are offered. */
  productId?: string;
}) {
  const a = ta();
  const w = t();
  const stock = useLoad(() => api<StockData>(`/manage/${code}/stock`), [code]);
  const rules = useLoad(() => api<ShopAuctions>(`/manage/${code}/auctions`), [code]);
  const places = usePostPlaces(code, true);
  const [chosen, setChosen] = useState<number | null>(again?.variantId ?? null);
  const birr = (v: number | null | undefined) => (v ? String(v / 100) : "");
  const [f, setF] = useState({
    first: birr(again?.first),
    step: birr(again?.step),
    reserve: birr(again?.reserve),
    buyNow: birr(again?.buyNow),
  });
  const [later, setLater] = useState(false);
  const [starts, setStarts] = useState("");
  const [ends, setEnds] = useState(usualEnd);
  // Null until touched: the first channel is on, as in the picture.
  const [post, setPost] = useState<number[] | null>(null);
  // The second step: paying to host it, for shops without the badge.
  const [hosting, setHosting] = useState(false);
  const pay = useReceipt(rules.data?.methods ?? [], (p) => uploadDealReceipt(code, p));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (stock.error && !stock.data) return <Failed text={stock.error} retry={stock.reload} />;
  if (!stock.data || !rules.data)
    return rules.error ? <Failed text={rules.error} retry={rules.reload} /> : <Loading />;
  const items = stock.data.items.filter(
    (i) =>
      i.shown &&
      !i.hiddenByYeneStore &&
      i.left > 0 &&
      !rules.data!.busy.includes(i.variantId) &&
      (!productId || i.publicId === productId),
  );
  const item = items.find((i) => i.variantId === (chosen ?? (items.length === 1 ? items[0]!.variantId : 0)));
  if (!item)
    return (
      <div className="app own">
        <PageTitle text={a.chooseItem} />
        <PickItem items={items} onPick={(i) => setChosen(i.variantId)} line={(i) => etb(i.priceSantim)} />
      </div>
    );
  const posting = post ?? places.slice(0, 1).map((c) => c.id);
  const first = toSantim(f.first);
  const step = toSantim(f.step);
  const reserve = f.reserve ? toSantim(f.reserve) : null;
  const buyNow = f.buyNow ? toSantim(f.buyNow) : null;
  const cost = item.costSantim ?? null;
  const risky = cost !== null && first !== null && (reserve ?? first) < cost;
  const ready =
    first !== null &&
    step !== null &&
    (!f.reserve || reserve !== null) &&
    (!f.buyNow || buyNow !== null) &&
    fromBox(ends) !== null &&
    (!later || fromBox(starts) !== null);
  const fee = rules.data.feeSantim;
  const auction = (paid: object | null) => ({
    productId: item.publicId,
    variantId: item.variantId,
    firstSantim: first,
    stepSantim: step,
    reserveSantim: reserve,
    buyNowSantim: buyNow,
    startsAt: later ? fromBox(starts) : null,
    endsAt: fromBox(ends),
    channels: posting,
    fee: paid,
  });
  /** Nobody pays for an auction that would be refused anyway: the server looks at it first. */
  const toPay = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/manage/${code}/auctions/check`, { body: auction(null) });
      setHosting(true);
      window.scrollTo(0, 0);
    } catch (err) {
      hapticNotify("error");
      setError(says(err));
      rules.reload();
    } finally {
      setBusy(false);
    }
  };
  const start = async (paid: object | null = null) => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ number: number; notPosted: string | null }>(`/manage/${code}/auctions`, {
        body: auction(paid),
      });
      hapticNotify("success");
      nav.replace({
        name: "manageAuction",
        code,
        id: r.number,
        ...(r.notPosted ? { note: a.notPosted(r.notPosted) } : {}),
      });
    } catch (err) {
      hapticNotify("error");
      setError(says(err));
      setBusy(false);
      // The fee may have changed, or the shop got its badge meanwhile.
      rules.reload();
    }
  };
  if (hosting && fee > 0)
    return (
      <HostStep
        code={code}
        item={{ name: fullName(item), photo: item.photo, firstSantim: first ?? 0 }}
        auctions={rules.data}
        pay={pay}
        busy={busy}
        error={error}
        onPay={(f) => void start(f)}
        onBack={() => {
          setError(null);
          setHosting(false);
        }}
        nav={nav}
      />
    );
  const box = (k: keyof typeof f, label: string, sub?: string, hint?: string) => (
    <label className={`it${sub ? " tall" : ""}`}>
      <span>
        {label}
        {sub && <small className="sub">{sub}</small>}
      </span>
      <input
        className="au-in"
        inputMode="numeric"
        value={f[k]}
        placeholder={hint ?? "0"}
        maxLength={12}
        onChange={(e) => setF({ ...f, [k]: e.target.value.replace(/[^\d,]/g, "") })}
      />
    </label>
  );
  const time = (label: string, value: string, set: (v: string) => void) => (
    <label className="it">
      <span>{label}</span>
      <input
        className="au-in wide"
        type="datetime-local"
        value={value}
        min={toBox(new Date().toISOString())}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
  return (
    <div className="app own" style={{ paddingBottom: 130 }}>
      <PageTitle text={a.newAuction} />
      <div className="g">
        <button className="ci" disabled={items.length < 2} onClick={() => setChosen(0)}>
          <ItemThumb src={item.photo} />
          <div className="m">
            <div className="n">{fullName(item)}</div>
            <div className="v">{cost !== null ? a.cost(etb(cost)) : a.usual(etb(item.priceSantim))}</div>
          </div>
          {items.length > 1 && <Chev />}
        </button>
      </div>
      <div className="g nt">
        {box("first", a.firstPrice, undefined, amount(Math.round(item.priceSantim / 200) * 100))}
        {box("step", a.eachAdds, a.atLeast, "50")}
        {box("reserve", a.lowest, a.lowestNote, a.optional)}
        {box("buyNow", a.buyNowPrice, a.buyNowNote, a.optional)}
      </div>
      {risky && <p className="foot bad">{a.underCost}</p>}
      <div className="g nt">
        <div className="it">
          <span>{a.startsWhen}</span>
          <select
            className="inl set"
            style={{ flex: "none", textAlign: "right", direction: "ltr" }}
            aria-label={a.startsWhen}
            value={later ? "later" : "now"}
            onChange={(e) => setLater(e.target.value === "later")}
          >
            <option value="now">{a.now}</option>
            <option value="later">{a.other}</option>
          </select>
        </div>
        {later && time(a.startsWhen, starts, setStarts)}
        {time(a.endsWhen, ends, setEnds)}
      </div>
      <p className="foot">{a.endsNote(rules.data.rules.maxDays)}</p>
      {places.length > 0 && (
        <>
          <div className="gl">{a.postItNote}</div>
          <div className="g">
            <ChannelRows channels={places} picked={posting} onPick={setPost} />
          </div>
        </>
      )}
      {fee > 0 && (
        <div className="g nt">
          <Row icon="cash" colour="#2a78c0" label={tdp().hostFee} sub={tdp().hostFeeNote} value={etb(fee)} />
        </div>
      )}
      {error && <Notice text={error} error />}
      <div className="bar">
        <button
          className="pill blue"
          disabled={!ready || busy}
          onClick={() => {
            void (fee === 0 ? start() : toPay());
          }}
        >
          {busy ? w.loading : fee > 0 ? tdp().next : a.startIt}
        </button>
      </div>
    </div>
  );
}

/** Pictures 8c and 8d: one of the shop's auctions, while it runs and after. */
export function ShopAuctionView({
  code,
  id,
  nav,
  role,
  note,
}: {
  code: string;
  id: number;
  nav: Nav;
  role: "owner" | "manager" | "staff";
  note?: string;
}) {
  const a = ta();
  const w = t();
  const base = `/manage/${code}/auctions/${id}`;
  const page = useLoad(async () => {
    const d = await api<ShopAuctionFull>(base);
    return { ...d, gap: clockGap(d.now) };
  }, [base]);
  const now = useNow(1000) + (page.data?.gap ?? 0);
  useRefresh(page.reload, 8_000);
  const [stopping, setStopping] = useState(false);
  const [notBought, setNotBought] = useState(false);
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const d = page.data;
  if (!d) return <Loading />;
  const editor = role !== "staff";
  const act = async (what: "stop" | "offer" | "keep" | "bought", body: object = {}) => {
    setBusy(true);
    setError(null);
    try {
      await api(`${base}/${what}`, { body });
      hapticNotify("success");
      setStopping(false);
      setNotBought(false);
    } catch (err) {
      hapticNotify("error");
      setError(says(err));
    } finally {
      setBusy(false);
      page.reload();
    }
  };
  const kept = (santim: number) =>
    d.costSantim === null
      ? undefined
      : santim >= d.costSantim
        ? a.keep(etb(santim - d.costSantim))
        : a.lose(etb(d.costSantim - santim));
  const open = d.status === "open";
  const paying = d.status === "paying";
  const reached = d.reserveSantim === null || (d.priceSantim ?? 0) >= d.reserveSantim;
  const again = (
    <Row
      icon="again"
      colour="#2a78c0"
      label={a.again}
      sub={a.againNote}
      onClick={() =>
        nav.go({
          name: "manageAuctionNew",
          code,
          again: {
            variantId: d.variantId,
            first: d.firstSantim,
            step: d.stepSantim,
            reserve: d.reserveSantim,
            buyNow: d.buyNowSantim,
          },
        })
      }
    />
  );

  if (stopping)
    return (
      <div className="app own" style={{ paddingBottom: 190 }}>
        <PageTitle text={a.stopIt} />
        <p className="lead">{paying ? tdp().hostStop : a.stopWhy}</p>
        <div className="g">
          <label className="it">
            <textarea
              value={why}
              rows={3}
              maxLength={300}
              aria-label={a.reason}
              placeholder={paying ? tdp().hostStopHint : a.stopWhyHint}
              onChange={(e) => setWhy(e.target.value)}
            />
          </label>
        </div>
        <NeedLetters text={why} min={5} />
        {error && <Notice text={error} error />}
        <div className="bar col">
          <button
            className="pill red"
            disabled={busy || why.trim().length < 5}
            onClick={() => void act("stop", { reason: why.trim() })}
          >
            {a.stopIt}
          </button>
          <button className="pill grey" disabled={busy} onClick={() => setStopping(false)}>
            {w.cancel}
          </button>
        </div>
      </div>
    );

  const winRow = d.winner && (
    <Row
      left={<PersonDot name={d.winner.name} />}
      label={d.status === "lapsed" ? d.winner.name : a.wonBy(d.winner.name)}
      sub={
        d.status === "won" && d.winUntil
          ? a.mustFinish(soonAt(d.winUntil, now))
          : d.status === "lapsed"
            ? a.didntFinish
            : d.winner.times
              ? a.boughtTimes(d.winner.times)
              : a.newBuyer
      }
      onClick={
        d.orderNumber ? () => nav.go({ name: "manageOrder", code, number: d.orderNumber! }) : undefined
      }
    />
  );
  return (
    <div className="app own">
      <PageTitle text={d.name} />
      {note && <Notice text={note} error />}
      {error && <Notice text={error} error />}
      {open ? (
        <PricePanel {...d} now={now} />
      ) : (
        <div className="au-win">
          {d.status === "sold" && (
            <div className="tile" style={{ background: "#34c759" }}>
              <Icon name="trophy" size={32} />
            </div>
          )}
          <b>
            {d.winner && d.status === "sold"
              ? a.soldFor(etb(d.winner.santim))
              : (a.state[d.status] ?? a.ended)}
          </b>
          {d.winner && d.status !== "lapsed" && <span>{kept(d.winner.santim)}</span>}
          {d.checking && <span>{a.teamLooks}</span>}
          {paying && <span>{tdp().hostWaits}</span>}
          {d.stopReason && <span>{a.ownWords(d.stopReason)}</span>}
        </div>
      )}
      {paying && (
        <div className="g">
          <div className="ci">
            <ItemThumb src={d.photoUrl} type={d.shop.type} />
            <div className="m">
              <div className="n">{d.name}</div>
              <div className="v">
                {[a.startsAt(etb(d.firstSantim)), a.ends(soonAt(d.endsAt, now))].join(" · ")}
              </div>
            </div>
          </div>
        </div>
      )}
      {!paying && (
        <div className="stats">
          <div>
            <b>{d.bids}</b>
            <small>{a.bidsCount(d.bids)}</small>
          </div>
          <div>
            <b>{d.people}</b>
            <small>{a.peopleCount(d.people)}</small>
          </div>
          <div>
            <b>{d.opened}</b>
            <small>{a.openedIt}</small>
          </div>
        </div>
      )}
      {open && d.priceSantim !== null && (d.reserveSantim !== null || d.costSantim !== null) && (
        <div className="g">
          <Row
            icon={reached ? "check" : "clock"}
            colour={reached ? "#34c759" : "#8e8e93"}
            label={d.reserveSantim === null ? kept(d.priceSantim)! : reached ? a.reached : a.notReached}
            sub={d.reserveSantim === null ? null : reached ? kept(d.priceSantim) : a.notReachedNote}
          />
        </div>
      )}
      {winRow && <div className="g">{winRow}</div>}
      {d.status === "sold" && !d.orderNumber && <p className="foot">{a.asRequest}</p>}
      {editor && d.sayUntil && (
        <>
          <div className="gl">{tdp().didBuy}</div>
          <div className="au-two">
            <button className="pill grey danger" disabled={busy} onClick={() => setNotBought(true)}>
              {tdp().notBought}
            </button>
            <button
              className="pill blue"
              disabled={busy}
              onClick={() => void act("bought", { bought: true })}
            >
              {tdp().bought}
            </button>
          </div>
          <p className="foot">{tdp().didBuyNote(soonAt(d.sayUntil, now))}</p>
        </>
      )}
      {notBought && (
        <Ask
          text={tdp().notBoughtAsk}
          yes={tdp().yesNot}
          no={w.cancel}
          busy={busy}
          onYes={() => void act("bought", { bought: false })}
          onNo={() => setNotBought(false)}
        />
      )}

      {editor && d.status === "won" && d.next && (
        <>
          <div className="gl">{a.ifNot}</div>
          <div className="g">
            <Row
              left={<PersonDot name={d.next.name} />}
              label={a.offerTo(d.next.name)}
              sub={a.theirBid(etb(d.next.santim))}
              value={d.winUntil ? soonAt(d.winUntil, now) : undefined}
            />
          </div>
          <p className="foot">{a.offerAfter}</p>
        </>
      )}
      {editor && d.status === "lapsed" && (
        <>
          <div className="gl">{a.whatNow}</div>
          <div className="g">
            {d.next && (
              <Row
                left={<PersonDot name={d.next.name} />}
                label={a.offerTo(d.next.name)}
                sub={a.theirBid(etb(d.next.santim))}
                onClick={busy ? undefined : () => void act("offer")}
              />
            )}
            <Row
              icon="box"
              colour="#8e8e93"
              label={a.keepIt}
              onClick={busy ? undefined : () => void act("keep")}
            />
          </div>
        </>
      )}
      {editor && ["unsold", "stopped"].includes(d.status) && <div className="g">{again}</div>}
      {["won", "sold"].includes(d.status) && d.orderNumber && <p className="foot">{a.intoOrders}</p>}

      {d.bidList.length > 0 ? (
        <>
          <div className="gl">{a.bidsWord}</div>
          <div className="g">
            {d.bidList.map((b) => (
              <Row
                key={b.id}
                left={<PersonDot name={b.name} />}
                label={b.name}
                sub={`${b.times ? a.boughtTimes(b.times) : a.newBuyer} · ${stepTime(b.at)}`}
                value={amount(b.amountSantim)}
              />
            ))}
          </div>
        </>
      ) : (
        open && <p className="empty">{a.noBids}</p>
      )}
      {editor && (open || paying) && (
        <p className="lead" style={{ textAlign: "center" }}>
          <button className="linkb grey" onClick={() => setStopping(true)}>
            {a.stopIt}
          </button>
        </p>
      )}
    </div>
  );
}

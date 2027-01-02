import { useEffect, useState, type ReactNode } from "react";
import type { Nav } from "../App";
import { Icon, ProductArt } from "../components/Icon";
import { CardPrice, SaleTag } from "../components/Price";
import { addisIso, addisParts, nextHour } from "../lib/ad-time";
import { api, type Me, type PayMethod } from "../lib/api";
import {
  useLeft,
  type AdminDay,
  type DealCard,
  type DealChoice,
  type DealDay,
  type DealItem,
  type DealsPage,
  type ShopDays,
  type ShopDealDay,
} from "../lib/deals";
import { language, t } from "../lib/i18n";
import { tds } from "../lib/i18n-deals";
import { useKinds } from "../lib/kinds";
import { allowLeave, useLeaveGuard } from "../lib/leave-guard";
import { referenceOk } from "../lib/letters";
import { useDebounced, useLoad, useOffFeatures, useRefresh, when } from "../lib/load";
import { amount, etb } from "../lib/money";
import { uploadDealReceipt } from "../lib/photo";
import { askToMessage, haptic, hapticNotify, isInTelegram } from "../lib/telegram";
import { fromSantim, toSantim } from "../lib/variants";
import { PayForm } from "./BillingViews";
import { Chev, Failed, ItemThumb, Loading, Notice, PageTitle } from "./common";
import { Switch } from "./DeliveryView";
import { ItemCard } from "./MarketViews";
import { Ask, Row } from "./MoneyParts";
import { KindChips } from "./WholesaleViews";

/**
 * Deals day, as design-renders-2027-01-01-six/3-deals.png draws it: the black block on the home
 * page, the page of deals, a shop's items in it, and the team's side.
 */

const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : t().errSomething);
const dayName = (d: Pick<DealDay, "nameEn" | "nameAm">) => (language() === "am" ? d.nameAm : d.nameEn);

/** "Wed 6 Jan, 08:00 to 20:00", with the second date when it ends on another day. */
function daySpan(d: Pick<DealDay, "startsAt" | "endsAt">) {
  const end = addisParts(d.endsAt);
  return tds().runs(when(d.startsAt), addisParts(d.startsAt).date === end.date ? end.time : when(d.endsAt));
}

// ── Buyers ───────────────────────────────────────────────────

/** 09 42 10: hours, minutes, seconds left; with days when there are any. */
function Countdown({ now, end, onDone }: { now: string; end: string; onDone: () => void }) {
  const d = tds();
  const s = Math.ceil(useLeft(now, end) / 1000);
  const over = s <= 0;
  // A moment later, so the server's clock has passed the time too.
  useEffect(() => {
    if (!over) return;
    const id = setTimeout(onDone, 1500);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over, now]);
  const two = (n: number) => String(n).padStart(2, "0");
  const days = Math.floor(s / 86_400);
  const [h, m] = [Math.floor((s % 86_400) / 3600), Math.floor((s % 3600) / 60)];
  const boxes = days ? [d.days(days), two(h), two(m)] : [two(h), two(m), two(s % 60)];
  return (
    <span className="cdown" role="timer" aria-label={d.timeLeft(days, h, m)}>
      {boxes.map((b, i) => (
        <i key={i}>{b}</i>
      ))}
    </span>
  );
}

/** "Remind me": one message when the day starts. */
function RemindButton({ day, on, onChange }: { day: DealDay; on: boolean; onChange: (on: boolean) => void }) {
  const d = tds();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const tap = async () => {
    setBusy(true);
    setNote(null);
    haptic();
    try {
      // The bot may only write to people who allow it.
      if (!on && isInTelegram() && !(await askToMessage())) return setNote(d.remindAllow);
      await api(`/market/deals/${day.id}/remind`, { method: "PUT", body: { on: !on } });
      hapticNotify("success");
      onChange(!on);
    } catch (e) {
      setNote(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button
        className={`remind${on ? " on" : ""}`}
        aria-pressed={on}
        disabled={busy}
        onClick={() => void tap()}
      >
        <Icon name={on ? "check" : "bell"} size={17} />
        {on ? d.reminded : d.remindMe}
      </button>
      <small className="remind-n">{note ?? d.remindNote}</small>
    </>
  );
}

/** The block at the top of the home page, while a day runs and shortly before. Else nothing. */
export function DealsHomeBlock({ nav }: { nav: Nav }) {
  const off = useOffFeatures().has("deals");
  const page = useLoad(() => api<DealsPage>("/market/deals?home=1"), []);
  const p = page.data;
  if (off || !p?.day || (p.day.running && !p.items.length)) return null;
  const day = p.day;
  const open = () => nav.go({ name: "marketDeals" });
  return (
    <section className="dealbox" aria-label={dayName(day)}>
      <button className="dealbox-h" onClick={open}>
        <b>{dayName(day)}</b>
        <Countdown now={p.now} end={day.running ? day.endsAt : day.startsAt} onDone={page.reload} />
      </button>
      {day.running ? (
        <div className="dealbox-r">
          {p.items.map((i) => (
            <button
              key={`${i.shop.code}/${i.publicId}`}
              aria-label={`${i.name}, ${etb(i.priceFrom)}`}
              onClick={() => nav.go({ name: "product", code: i.shop.code, id: i.publicId, from: "market" })}
            >
              <div className="ph">
                <ProductArt src={i.photo} type={i.shop.type} />
                <SaleTag pct={i.salePct} />
              </div>
              <span>
                {amount(i.priceFrom)}
                {i.wasFrom != null && i.wasFrom > i.priceFrom && <s>{amount(i.wasFrom)}</s>}
              </span>
            </button>
          ))}
          <button className="dealbox-all" onClick={open}>
            {tds().seeAll}
          </button>
        </div>
      ) : (
        <div className="dealbox-b">
          <p>{tds().startsAt(when(day.startsAt))}</p>
          <RemindButton day={day} on={p.reminded} onChange={(reminded) => page.setData({ ...p, reminded })} />
        </div>
      )}
    </section>
  );
}

/** Every item of the day: top places first, how many are sold, and the time left. */
export function MarketDealsView({ nav }: { nav: Nav }) {
  const d = tds();
  const kinds = useKinds();
  const [type, setType] = useState<string | null>(null);
  const load = (from = 0) =>
    api<DealsPage>(
      `/market/deals?${new URLSearchParams({ ...(type ? { type } : {}), ...(from ? { from: String(from) } : {}) })}`,
    );
  const page = useLoad(() => load(), [type]);
  const [busy, setBusy] = useState(false);
  // Back from the background: the time left counts from the server's clock again.
  useRefresh(() => {
    if (!page.data || page.data.items.length <= 24) page.reload();
  }, 120_000);
  const p = page.data;
  if (page.error && !p) return <Failed text={page.error} retry={page.reload} />;
  const more = async () => {
    setBusy(true);
    try {
      const next = await load(p!.items.length);
      const has = new Set(p!.items.map((i) => `${i.shop.code}/${i.publicId}`));
      page.setData({
        ...next,
        items: [...p!.items, ...next.items.filter((i) => !has.has(`${i.shop.code}/${i.publicId}`))],
      });
    } catch {
      // The button stays, to try again.
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="app plain">
      <PageTitle text={p?.day ? dayName(p.day) : d.deals} />
      {!p ? (
        <Loading />
      ) : !p.day ? (
        <p className="empty">{d.noDeals}</p>
      ) : (
        <>
          <div className="dealbar">
            <b>{p.day.running ? d.endsIn : d.startsIn}</b>
            <Countdown now={p.now} end={p.day.running ? p.day.endsAt : p.day.startsAt} onDone={page.reload} />
          </div>
          {!p.day.running ? (
            <div className="dealsoon">
              <p>{daySpan(p.day)}</p>
              <RemindButton
                day={p.day}
                on={p.reminded}
                onChange={(reminded) => page.setData({ ...p, reminded })}
              />
            </div>
          ) : (
            <>
              {p.types.length > 1 && (
                <KindChips
                  types={p.types}
                  type={type}
                  onPick={setType}
                  kinds={kinds}
                  count={p.types.reduce((n, k) => n + k.n, 0)}
                />
              )}
              {p.items.length === 0 ? (
                <p className="empty">{d.noDealItems}</p>
              ) : (
                <div className="grid">
                  {p.items.map((i) => (
                    <ItemCard
                      key={`${i.shop.code}/${i.publicId}`}
                      p={{ ...i, meta: null }}
                      nav={nav}
                      price={<SoldPrice i={i} />}
                    />
                  ))}
                </div>
              )}
              {p.more && (
                <button className="cx" disabled={busy} onClick={() => void more()}>
                  {busy ? t().loading : d.more}
                </button>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

/** The price, and a red line that fills as the item sells. */
function SoldPrice({ i }: { i: DealCard }) {
  return (
    <>
      <CardPrice p={i} />
      {i.of > 0 && (
        <>
          <div className="soldbar" aria-hidden="true">
            <i style={{ width: `${Math.min(100, Math.round((i.sold / i.of) * 100))}%` }} />
          </div>
          <div className="cm">{tds().soldOf(i.sold, i.of)}</div>
        </>
      )}
    </>
  );
}

// ── Shops ────────────────────────────────────────────────────

/** Why a shop can't add items now, in one place for both pages. */
function CantNote({
  p,
  code,
  nav,
}: {
  p: Pick<ShopDays, "on" | "allowed" | "takesOrders">;
  code: string;
  nav: Nav;
}) {
  const d = tds();
  if (!p.takesOrders) return <Notice text={d.asksOnly} />;
  if (!p.on) return <Notice text={d.dealsOff} />;
  if (p.allowed) return null;
  return (
    <>
      <Notice text={d.dealsPlan} />
      <div className="g">
        <button className="it" onClick={() => nav.go({ name: "manageBilling", code })}>
          <span className="a-ink">{d.seePlans}</span>
        </button>
      </div>
    </>
  );
}

export function DealDaysView({ code, nav, tabs }: { code: string; nav: Nav; tabs: ReactNode }) {
  const d = tds();
  const page = useLoad(() => api<ShopDays>(`/manage/${code}/deals`), [code]);
  const p = page.data;
  if (page.error && !p) return <Failed text={page.error} retry={page.reload} />;
  return (
    <div className="app own">
      <PageTitle text={d.dealsDay} />
      {!p ? (
        <Loading />
      ) : (
        <>
          <CantNote p={p} code={code} nav={nav} />
          {p.days.length === 0 ? (
            <p className="empty">{d.noDays}</p>
          ) : (
            <div className="g">
              {p.days.map((x) => (
                <Row
                  key={x.id}
                  icon="clock"
                  colour="var(--dealtile)"
                  label={dayName(x)}
                  sub={[daySpan(x), d.sentN(x.waiting, x.approved)].filter(Boolean).join(" · ")}
                  value={d.dayState[x.state]}
                  onClick={() => nav.go({ name: "manageDeal", code, id: x.id })}
                />
              ))}
            </div>
          )}
        </>
      )}
      {tabs}
    </div>
  );
}

const ITEM_TONE = { waiting: undefined, approved: "in", declined: "bad", withdrawn: undefined } as const;

/** One day for a shop: its items in it, adding more, and the paid places at the top. */
export function DealDayView({ code, id, nav }: { code: string; id: number; nav: Nav }) {
  const d = tds();
  const page = useLoad(() => api<ShopDealDay>(`/manage/${code}/deals/${id}`), [code, id]);
  const [open, setOpen] = useState<DealItem | null>(null);
  const [asking, setAsking] = useState(false);
  const [topFor, setTopFor] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const p = page.data;
  if (page.error && !p) return <Failed text={page.error} retry={page.reload} />;
  if (!p) return <Loading />;
  const live = p.day.state === "coming" || p.day.state === "running";
  const can = live && p.on && p.allowed && p.takesOrders;
  const inDay = p.items.filter((i) => i.status === "waiting" || i.status === "approved");
  const canTop = inDay.filter((i) => !i.top);
  const takeOut = async () => {
    setBusy(true);
    setError(null);
    try {
      page.setData(
        await api<ShopDealDay>(`/manage/${code}/deal-items/${open!.id}/withdraw`, { method: "POST" }),
      );
      hapticNotify("success");
    } catch (e) {
      hapticNotify("error");
      setError(errorText(e));
    }
    setBusy(false);
    setAsking(false);
    setOpen(null);
  };
  const buyTop = (item: number) => nav.go({ name: "manageDealTop", code, id, item });
  return (
    <div className="app own" style={can ? { paddingBottom: 120 } : undefined}>
      <PageTitle text={dayName(p.day)} />
      <div className="g">
        <Row
          icon="clock"
          colour="var(--dealtile)"
          label={daySpan(p.day)}
          sub={d.atLeastOff(p.day.minPercent)}
        />
      </div>
      {p.day.cancelNote !== null && p.day.state === "cancelled" && (
        <Notice text={d.dayOff(p.day.cancelNote)} />
      )}
      {live && <CantNote p={p} code={code} nav={nav} />}
      {error && <Notice text={error} error />}
      <div className="gl">{d.yourItems}</div>
      {p.items.length === 0 ? (
        <p className="empty">{d.atMostItems(p.day.maxItems)}</p>
      ) : (
        <div className="g">
          {p.items.map((i) => (
            <Row
              key={i.id}
              left={<ItemThumb src={i.photo} />}
              label={i.name}
              sub={[
                i.top === "yes" ? d.topPaid : i.top === "checking" ? d.topChecking : null,
                i.status === "declined" && i.note ? d.reason(i.note) : null,
                priceWords(i),
              ]
                .filter(Boolean)
                .join(" · ")}
              value={d.itemState[i.status]}
              tone={ITEM_TONE[i.status]}
              onClick={() => setOpen(i)}
            />
          ))}
        </div>
      )}
      <p className="gl tight">{d.lowestNote}</p>
      {p.canPay && can && p.day.topPlaces > 0 && inDay.length > 0 && (
        <>
          <div className="gl">{d.beSeenFirst}</div>
          <div className="g">
            <Row
              label={d.topPlace}
              sub={p.topLeft > 0 ? d.placesLeft(p.topLeft) : d.noPlaces}
              value={etb(p.day.topSantim)}
              onClick={
                p.topLeft > 0 && canTop.length
                  ? () => (canTop.length === 1 ? buyTop(canTop[0]!.id) : setTopFor(true))
                  : undefined
              }
            />
          </div>
          <p className="gl tight">{d.topNote}</p>
        </>
      )}
      {can && (
        <div className="bar">
          <button
            className="pill blue"
            disabled={inDay.length >= p.day.maxItems}
            onClick={() => nav.go({ name: "manageDealAdd", code, id })}
          >
            {inDay.length >= p.day.maxItems ? d.atMostItems(p.day.maxItems) : d.addItems}
          </button>
        </div>
      )}
      {topFor && (
        <Sheet title={d.chooseTopItem} onClose={() => setTopFor(false)}>
          <div className="g">
            {canTop.map((i) => (
              <Row
                key={i.id}
                left={<ItemThumb src={i.photo} />}
                label={i.name}
                sub={priceWords(i)}
                onClick={() => buyTop(i.id)}
              />
            ))}
          </div>
        </Sheet>
      )}
      {open && !asking && (
        <Sheet title={open.name} sub={d.itemState[open.status]} onClose={() => setOpen(null)}>
          <ItemPrices i={open} />
          {live &&
            (open.status === "waiting" || (open.status === "approved" && p.day.state === "coming")) && (
              <div className="g">
                <button className="it" onClick={() => setAsking(true)}>
                  <span className="red-text">{d.takeOut}</span>
                </button>
              </div>
            )}
        </Sheet>
      )}
      {open && asking && (
        <Ask
          text={d.takeOutAsk(open.name)}
          yes={d.takeOut}
          no={d.keep}
          busy={busy}
          onYes={() => void takeOut()}
          onNo={() => setAsking(false)}
        />
      )}
    </div>
  );
}

const priceWords = (i: DealItem) => {
  const all = i.prices.map((v) => v.priceSantim);
  if (!all.length) return null;
  const [low, high] = [Math.min(...all), Math.max(...all)];
  return low === high ? etb(low) : `${etb(low)} – ${amount(high)}`;
};

/** Each version's deal price, and what it is counted from. */
function ItemPrices({ i }: { i: DealItem }) {
  const d = tds();
  return (
    <>
      <div className="g">
        {i.prices.map((v) => (
          <Row
            key={v.variantId}
            label={v.options.join(" · ") || i.name}
            sub={d.wasNow(amount(v.priceSantim), amount(v.fromSantim))}
            value={d.minPercentOff(v.percent)}
          />
        ))}
      </div>
      {(i.knownSince || i.note) && (
        <p className="gl tight">
          {[i.note ? d.reason(i.note) : null, i.knownSince ? d.shortHistory(when(i.knownSince)) : null]
            .filter(Boolean)
            .join(" ")}
        </p>
      )}
    </>
  );
}

/** A small page over the bottom of the screen. */
export function Sheet({
  title,
  sub,
  onClose,
  children,
}: {
  title: string;
  sub?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div
        className="sheet follow-sheet"
        role="dialog"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <i className="grab" />
        <h2>
          {title}
          {sub && <small>{sub}</small>}
        </h2>
        {children}
      </div>
    </div>
  );
}

/** What was typed for one item: one price, one percent, or a price for each version. */
type Picked = { c: DealChoice; one: string; each: Record<number, string> | null };
const sameNow = (c: DealChoice) => c.variants.every((v) => v.priceSantim === c.variants[0]!.priceSantim);
const mostOf = (c: DealChoice) => Math.min(...c.variants.map((v) => v.mostSantim));

/** What to send for an item, or null while something is missing or too little off. */
function toSend(x: Picked, minPercent: number) {
  if (x.each) {
    const prices = x.c.variants.map((v) => ({
      variantId: v.id,
      priceSantim: toSantim(x.each![v.id] ?? "") ?? 0,
    }));
    return prices.every((v, i) => v.priceSantim > 0 && v.priceSantim <= x.c.variants[i]!.mostSantim)
      ? { publicId: x.c.publicId, prices }
      : null;
  }
  if (sameNow(x.c)) {
    const price = toSantim(x.one) ?? 0;
    return price > 0 && price <= mostOf(x.c)
      ? { publicId: x.c.publicId, prices: x.c.variants.map((v) => ({ variantId: v.id, priceSantim: price })) }
      : null;
  }
  const percent = Number(x.one);
  return Number.isInteger(percent) && percent >= minPercent && percent <= 95
    ? { publicId: x.c.publicId, percent }
    : null;
}

/** Choosing items and their deal price, as the "Shop owner" picture. */
export function DealAddView({ code, id, nav }: { code: string; id: number; nav: Nav }) {
  const d = tds();
  const [q, setQ] = useState("");
  const find = useDebounced(q.trim());
  const day = useLoad(() => api<ShopDealDay>(`/manage/${code}/deals/${id}`), [code, id]);
  const list = useLoad(
    () =>
      api<{ items: DealChoice[] }>(
        `/manage/${code}/deals/${id}/choices${find ? `?${new URLSearchParams({ q: find })}` : ""}`,
      ),
    [code, id, find],
  );
  const [picked, setPicked] = useState<Map<string, Picked>>(new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useLeaveGuard(!busy && picked.size > 0);
  const p = day.data;
  if (day.error && !p) return <Failed text={day.error} retry={day.reload} />;
  if (!p) return <Loading />;
  const min = p.day.minPercent;
  const left =
    p.day.maxItems - p.items.filter((i) => i.status === "waiting" || i.status === "approved").length;
  const full = picked.size >= left;
  const put = (x: Picked | null, key: string) => {
    const next = new Map(picked);
    if (x) next.set(key, x);
    else next.delete(key);
    setPicked(next);
  };
  // Chosen items stay at the top while another word is searched.
  const found = list.data?.items ?? [];
  const shown = [
    ...[...picked.values()].map((x) => x.c).filter((c) => !found.some((f) => f.publicId === c.publicId)),
    ...found,
  ];
  const ready = [...picked.values()].map((x) => toSend(x, min));
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/manage/${code}/deals/${id}/items`, { body: { items: ready } });
      hapticNotify("success");
      allowLeave();
      nav.back();
    } catch (e) {
      hapticNotify("error");
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <div className="app own" style={{ paddingBottom: 120 }}>
      <PageTitle text={d.addItems} />
      <label className="search">
        <Icon name="search" size={18} />
        <input
          value={q}
          placeholder={d.search}
          aria-label={d.search}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      {error && <Notice text={error} error />}
      {list.error ? (
        <Failed text={list.error} retry={list.reload} />
      ) : !list.data && !shown.length ? (
        <Loading />
      ) : !shown.length ? (
        <p className="empty">{d.noChoices}</p>
      ) : (
        <div className="g picks">
          {shown.map((c) => (
            <ChoiceRow
              key={c.publicId}
              c={c}
              min={min}
              x={picked.get(c.publicId) ?? null}
              full={full}
              onChange={(x) => put(x, c.publicId)}
            />
          ))}
        </div>
      )}
      <p className="gl tight">
        {d.lowestNote} {d.atMostItems(p.day.maxItems)}
        {language() === "am" ? "።" : "."}
      </p>
      <div className="bar">
        <button
          className="pill blue"
          disabled={busy || !picked.size || ready.some((r) => r === null)}
          onClick={() => void send()}
        >
          {busy ? t().loading : picked.size ? d.sendN(picked.size) : d.send}
        </button>
      </div>
    </div>
  );
}

function ChoiceRow({
  c,
  x,
  min,
  full,
  onChange,
}: {
  c: DealChoice;
  x: Picked | null;
  min: number;
  full: boolean;
  onChange: (x: Picked | null) => void;
}) {
  const d = tds();
  const same = sameNow(c);
  const now = Math.min(...c.variants.map((v) => v.priceSantim));
  const bad = x !== null && toSend(x, min) === null;
  const set = (one: string) => onChange(one || x ? { c, one, each: x?.each ?? null } : null);
  return (
    <div className="pick">
      <div className="it tall">
        <button
          className={`tick${x ? " on" : ""}`}
          role="checkbox"
          aria-checked={x !== null}
          aria-label={c.name}
          disabled={!x && full}
          onClick={() => {
            haptic();
            // Ticking fills in the smallest discount, which the shop can change.
            onChange(x ? null : { c, one: same ? fromSantim(mostOf(c)) : String(min), each: null });
          }}
        >
          {x && <Icon name="check" size={15} stroke={2.8} />}
        </button>
        <ItemThumb src={c.photo} />
        <span>
          {c.name}
          <small className={`sub${bad ? " red-text" : ""}`}>
            {bad && !x.each
              ? same
                ? d.atMost(etb(mostOf(c)))
                : d.atLeastOff(min)
              : [d.nowPrice(same ? amount(now) : `${amount(now)}+`), d.nLeft(c.left)].join(" · ")}
          </small>
        </span>
        {!x?.each && (
          <div className="inbox-w">
            <input
              className="inbox"
              inputMode="decimal"
              aria-label={same ? d.priceEach : d.offAll}
              placeholder="—"
              disabled={!x && full}
              value={x?.one ?? ""}
              maxLength={12}
              onChange={(e) => set(e.target.value.replace(same ? /[^\d.,]/g : /\D/g, ""))}
            />
            {!same && <i>%</i>}
          </div>
        )}
      </div>
      {x?.each &&
        c.variants.map((v) => {
          const typed = toSantim(x.each![v.id] ?? "") ?? 0;
          const wrong = typed <= 0 || typed > v.mostSantim;
          return (
            <div className="it tall sub-row" key={v.id}>
              <span>
                {v.options.join(" · ") || c.name}
                <small className={`sub${wrong ? " red-text" : ""}`}>{d.atMost(etb(v.mostSantim))}</small>
              </span>
              <input
                className="inbox"
                inputMode="decimal"
                aria-label={`${d.priceEach}: ${v.options.join(" ")}`}
                value={x.each![v.id] ?? ""}
                maxLength={12}
                onChange={(e) =>
                  onChange({ ...x, each: { ...x.each, [v.id]: e.target.value.replace(/[^\d.,]/g, "") } })
                }
              />
            </div>
          );
        })}
      {x && !same && (
        <button
          className="it sub-row"
          onClick={() =>
            onChange({
              ...x,
              each: x.each
                ? null
                : Object.fromEntries(c.variants.map((v) => [v.id, fromSantim(v.mostSantim)])),
            })
          }
        >
          <span className="a-ink">{x.each ? d.offAll : d.priceEach}</span>
        </button>
      )}
      {x && c.knownSince && <p className="gl tight">{d.shortHistory(when(c.knownSince))}</p>}
    </div>
  );
}

/** Paying for a place in the first row: the same form as ads. */
export function DealTopView({ code, id, item, nav }: { code: string; id: number; item: number; nav: Nav }) {
  const d = tds();
  const w = t();
  const page = useLoad(() => api<ShopDealDay>(`/manage/${code}/deals/${id}`), [code, id]);
  const [method, setMethod] = useState<PayMethod | null>(null);
  const [reference, setReference] = useState("");
  const [receipt, setReceipt] = useState<{ key: string; preview: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const p = page.data;
  if (page.error && !p) return <Failed text={page.error} retry={page.reload} />;
  if (!p) return <Loading />;
  const i = p.items.find((x) => x.id === item);
  const pick = async (f: File) => {
    setUploading(true);
    setError(null);
    try {
      setReceipt(await uploadDealReceipt(code, f));
      hapticNotify("success");
    } catch (e) {
      hapticNotify("error");
      setError(errorText(e));
    } finally {
      setUploading(false);
    }
  };
  const send = async () => {
    setBusy(true);
    setError(null);
    haptic("medium");
    try {
      await api(`/manage/${code}/deal-items/${item}/top`, {
        body: {
          method: method ?? p.methods[0],
          reference: reference.trim(),
          receiptKey: receipt!.key,
          // The price shown here; if it changed meanwhile the server says so instead of charging another.
          amountSantim: p.day.topSantim,
        },
      });
      hapticNotify("success");
      allowLeave();
      nav.back();
    } catch (e) {
      hapticNotify("error");
      setError(errorText(e));
      setBusy(false);
      page.reload();
    }
  };
  const ready = referenceOk(reference) && receipt !== null && !uploading && !busy;
  return (
    <div className="app own" style={{ paddingBottom: 130 }}>
      <PageTitle text={d.topPlace} />
      {error && <Notice text={error} error />}
      {i && (
        <div className="g">
          <Row left={<ItemThumb src={i.photo} />} label={i.name} sub={dayName(p.day)} />
        </div>
      )}
      <PayForm
        amountSantim={p.day.topSantim}
        methods={p.methods}
        payTo={p.payTo}
        method={method}
        onMethod={setMethod}
        reference={reference}
        onReference={setReference}
        hasReceipt={receipt !== null}
        preview={receipt?.preview ?? null}
        uploading={uploading}
        onPickReceipt={(f) => void pick(f)}
      />
      <p className="gl tight">{d.topNote}</p>
      <div className="bar col">
        <button className="pill blue" disabled={!ready} onClick={() => void send()}>
          {busy ? w.loading : w.sendPayment(etb(p.day.topSantim))}
        </button>
        {!busy && !uploading && !ready && <p>{!referenceOk(reference) ? w.needReference : w.needReceipt}</p>}
      </div>
    </div>
  );
}

// ── The team ─────────────────────────────────────────────────

export function AdminDealsView({ me, nav, tabs }: { me: Me; nav: Nav; tabs: ReactNode }) {
  const d = tds();
  const off = useOffFeatures().has("deals");
  const page = useLoad(() => api<{ now: string; days: AdminDay[] }>("/admin/deals"), []);
  const p = page.data;
  if (page.error && !p) return <Failed text={page.error} retry={page.reload} />;
  return (
    <div className="app own">
      <PageTitle text={d.dealsDay} />
      {off && <Notice text={d.dealsOff} />}
      {!p ? (
        <Loading />
      ) : (
        <>
          {me.platformRole === "super_admin" && (
            <div className="g">
              <Row
                icon="plus"
                colour="#2a78c0"
                label={d.newDay}
                onClick={() => nav.go({ name: "adminDealEdit" })}
              />
            </div>
          )}
          {p.days.length > 0 && (
            <div className="g">
              {p.days.map((x) => (
                <Row
                  key={x.id}
                  icon="clock"
                  colour="var(--dealtile)"
                  label={dayName(x)}
                  sub={[daySpan(x), d.sentN(x.waiting, x.approved)].filter(Boolean).join(" · ")}
                  value={d.dayState[x.state]}
                  onClick={() => nav.go({ name: "adminDeal", id: x.id })}
                />
              ))}
            </div>
          )}
        </>
      )}
      {tabs}
    </div>
  );
}

type Tab = "waiting" | "approved" | "other";
interface AdminDealPage {
  day: AdminDay;
  items: DealItem[];
  more: boolean;
  canChange: boolean;
  canDecide: boolean;
}

/** One day for the team: what it is, the items shops sent, and calling it off. */
export function AdminDealView({ id, nav }: { id: number; nav: Nav }) {
  const d = tds();
  const [tab, setTab] = useState<Tab | null>(null);
  const page = useLoad(() => api<AdminDealPage>(`/admin/deals/${id}?tab=${tab ?? "waiting"}`), [id, tab]);
  const [open, setOpen] = useState<DealItem | null>(null);
  const [why, setWhy] = useState<"decline" | "off" | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const p = page.data;
  if (page.error && !p) return <Failed text={page.error} retry={page.reload} />;
  if (!p) return <Loading />;
  const close = () => {
    setOpen(null);
    setWhy(null);
    setNote("");
    setError(null);
  };
  const act = async (path: string, body: object) => {
    setBusy(true);
    setError(null);
    try {
      await api(path, { body });
      hapticNotify("success");
      close();
      page.reload();
    } catch (e) {
      hapticNotify("error");
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const live = p.day.state === "coming" || p.day.state === "running";
  const more = async () => {
    setBusy(true);
    try {
      const next = await api<AdminDealPage>(`/admin/deals/${id}?tab=${tab}&before=${p.items.at(-1)!.id}`);
      page.setData({ ...next, items: [...p.items, ...next.items] });
    } catch {
      // The button stays, to try again.
    } finally {
      setBusy(false);
    }
  };
  const tabs: Array<[Tab, string, string, string, number | null]> = [
    ["waiting", "bell", "#ff9500", d.toCheck, p.day.waiting],
    ["approved", "check", "#34c759", d.approved, p.day.approved],
    ["other", "block", "#8e8e93", d.notTaken, null],
  ];
  const item = open && <Row left={<ItemThumb src={open.photo} />} label={open.name} sub={open.shop.name} />;
  return (
    <div className="app own">
      <PageTitle text={tab ? tabs.find((x) => x[0] === tab)![3] : dayName(p.day)} />
      {tab === null ? (
        <>
          {p.day.cancelNote !== null && p.day.state === "cancelled" && (
            <Notice text={d.dayOff(p.day.cancelNote)} />
          )}
          <div className="g nt">
            <div className="it kv">
              <span>{d.nameEn}</span>
              <em>{p.day.nameEn}</em>
            </div>
            <div className="it kv">
              <span>{d.nameAm}</span>
              <em>{p.day.nameAm}</em>
            </div>
            <div className="it kv">
              <span>{d.starts}</span>
              <em>{when(p.day.startsAt)}</em>
            </div>
            <div className="it kv">
              <span>{d.ends}</span>
              <em>{when(p.day.endsAt)}</em>
            </div>
            <div className="it kv">
              <span>{d.minPercent}</span>
              <em>{p.day.minPercent}%</em>
            </div>
            <div className="it kv">
              <span>{d.maxItems}</span>
              <em>{p.day.maxItems}</em>
            </div>
            <div className="it kv">
              <span>{d.topPlaces}</span>
              <em>{p.day.topPlaces ? `${p.day.topPlaces} · ${etb(p.day.topSantim)}` : 0}</em>
            </div>
            <div className="it kv">
              <span>{d.tell}</span>
              <em>{p.day.tell ? d.yes : d.no}</em>
            </div>
          </div>
          <div className="gl">{d.itemsSent}</div>
          <div className="g">
            {tabs.map(([k, icon, colour, label, n]) => (
              <Row
                key={k}
                icon={icon}
                colour={colour}
                label={label}
                value={n ?? undefined}
                onClick={() => setTab(k)}
              />
            ))}
          </div>
          {p.canChange && live && (
            <div className="g">
              <Row
                icon="sliders"
                colour="#8e8e93"
                label={d.changeDay}
                onClick={() => nav.go({ name: "adminDealEdit", id })}
              />
              <button className="it" onClick={() => setWhy("off")}>
                <span className="red-text">{d.callOff}</span>
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="g">
            <button className="it" onClick={() => setTab(null)}>
              <span className="a-ink">{dayName(p.day)}</span>
            </button>
          </div>
          {p.items.length === 0 ? (
            <p className="empty">{d.noneHere}</p>
          ) : (
            <div className="g">
              {p.items.map((i) => (
                <Row
                  key={i.id}
                  left={<ItemThumb src={i.photo} />}
                  label={i.name}
                  sub={[
                    i.shop.name,
                    i.prices.length
                      ? d.wasNow(priceWords(i)!, amount(Math.min(...i.prices.map((v) => v.fromSantim))))
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  value={i.prices.length ? `−${Math.min(...i.prices.map((v) => v.percent))}%` : undefined}
                  onClick={() => setOpen(i)}
                />
              ))}
            </div>
          )}
          {p.more && (
            <button className="cx" disabled={busy} onClick={() => void more()}>
              {busy ? t().loading : d.more}
            </button>
          )}
        </>
      )}
      {open && !why && (
        <Sheet title={open.name} sub={`${open.shop.name} · ${d.itemState[open.status]}`} onClose={close}>
          {error && <Notice text={error} error />}
          <div className="g">
            {item}
            <button
              className="it"
              onClick={() => nav.go({ name: "product", code: open.shop.code, id: open.publicId })}
            >
              <span className="a-ink">{d.seeItem}</span>
              <Chev />
            </button>
          </div>
          <ItemPrices i={open} />
          {live && p.canDecide && (open.status === "waiting" || open.status === "approved") && (
            <div className="leave-acts">
              {open.status === "waiting" && (
                <button
                  className="pill blue"
                  disabled={busy}
                  onClick={() => void act(`/admin/deal-items/${open.id}/decide`, { ok: true })}
                >
                  {d.approve}
                </button>
              )}
              <button className="pill grey red-text" disabled={busy} onClick={() => setWhy("decline")}>
                {d.decline}
              </button>
            </div>
          )}
        </Sheet>
      )}
      {why && (
        <Sheet
          title={why === "off" ? d.callOff : d.decline}
          sub={why === "off" ? d.callOffAsk : d.whyDecline}
          onClose={close}
        >
          {error && <Notice text={error} error />}
          <div className="g">
            <div className="it">
              <textarea
                aria-label={d.whyDecline}
                value={note}
                maxLength={300}
                autoFocus
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          </div>
          <div className="leave-acts">
            <button
              className="pill grey red-text"
              disabled={busy || note.trim().length < 3}
              onClick={() =>
                void (why === "off"
                  ? act(`/admin/deals/${id}/cancel`, { note: note.trim() })
                  : act(`/admin/deal-items/${open!.id}/decide`, { ok: false, note: note.trim() }))
              }
            >
              {busy ? t().loading : why === "off" ? d.callOff : d.decline}
            </button>
            <button className="pill grey" disabled={busy} onClick={close}>
              {d.cancel}
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

/** Making a day, or changing one. */
export function AdminDealEditView({ id, nav }: { id?: number; nav: Nav }) {
  const page = useLoad(async () => (id ? (await api<AdminDealPage>(`/admin/deals/${id}`)).day : null), [id]);
  if (!id) return <DayForm day={null} nav={nav} />;
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  return page.data ? <DayForm day={page.data} nav={nav} /> : <Loading />;
}

function DayForm({ day, nav }: { day: AdminDay | null; nav: Nav }) {
  const d = tds();
  const [f, setF] = useState(() => {
    const start = day ? day.startsAt : nextHour(Date.now(), 24 * 3600_000).toISOString();
    const end = day ? day.endsAt : new Date(Date.parse(start) + 12 * 3600_000).toISOString();
    const [s, e] = [addisParts(start), addisParts(end)];
    return {
      nameEn: day?.nameEn ?? "",
      nameAm: day?.nameAm ?? "",
      startDate: s.date,
      startTime: s.time,
      endDate: e.date,
      endTime: e.time,
      min: String(day?.minPercent ?? 15),
      max: String(day?.maxItems ?? 5),
      top: day ? fromSantim(day.topSantim) : "300",
      places: String(day?.topPlaces ?? 4),
      tell: day?.tell ?? true,
    };
  });
  const [first] = useState(() => JSON.stringify(f));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = JSON.stringify(f) !== first;
  useLeaveGuard(!busy && changed);
  const set = (k: keyof typeof f, v: string | boolean) => setF({ ...f, [k]: v });
  // The times may be chosen in a box that lets a day stay empty: then there is nothing to send.
  const startsAt = addisIso(f.startDate, f.startTime);
  const endsAt = addisIso(f.endDate, f.endTime);
  const top = toSantim(f.top || "0");
  const ok =
    f.nameEn.trim().length >= 2 &&
    f.nameAm.trim().length >= 2 &&
    startsAt !== null &&
    endsAt !== null &&
    startsAt < endsAt &&
    Number(f.min) >= 5 &&
    Number(f.max) >= 1 &&
    top !== null;
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(day ? `/admin/deals/${day.id}` : "/admin/deals", {
        method: day ? "PUT" : "POST",
        body: {
          nameEn: f.nameEn.trim(),
          nameAm: f.nameAm.trim(),
          // Untouched times go back exactly as they were: the boxes hold whole minutes only.
          startsAt:
            day &&
            addisParts(day.startsAt).date === f.startDate &&
            addisParts(day.startsAt).time === f.startTime
              ? day.startsAt
              : startsAt,
          endsAt,
          minPercent: Number(f.min),
          maxItems: Number(f.max),
          topSantim: top,
          topPlaces: Number(f.places) || 0,
          tell: f.tell,
        },
      });
      hapticNotify("success");
      allowLeave();
      nav.back();
    } catch (e) {
      hapticNotify("error");
      setError(errorText(e));
      setBusy(false);
    }
  };
  const number = (k: "min" | "max" | "top" | "places", label: string, sub?: string, unit?: ReactNode) => (
    <div className={`it${sub ? " tall" : ""}`}>
      <span>
        {label}
        {sub && <small className="sub">{sub}</small>}
      </span>
      <div className="inbox-w">
        {k === "top" && <i>ETB</i>}
        <input
          className="inbox"
          inputMode={k === "top" ? "decimal" : "numeric"}
          aria-label={label}
          value={f[k]}
          maxLength={k === "top" ? 10 : 3}
          onChange={(e) => set(k, e.target.value.replace(k === "top" ? /[^\d.,]/g : /\D/g, ""))}
        />
        {unit}
      </div>
    </div>
  );
  return (
    <div className="app own" style={{ paddingBottom: 120 }}>
      <PageTitle text={day ? d.changeDay : d.newDay} />
      {error && <Notice text={error} error />}
      <div className="g nt">
        <div className="it">
          <label htmlFor="dd-en">{d.nameEn}</label>
          <input id="dd-en" value={f.nameEn} maxLength={60} onChange={(e) => set("nameEn", e.target.value)} />
        </div>
        <div className="it">
          <label htmlFor="dd-am">{d.nameAm}</label>
          <input id="dd-am" value={f.nameAm} maxLength={60} onChange={(e) => set("nameAm", e.target.value)} />
        </div>
        {(
          [
            ["start", d.starts],
            ["end", d.ends],
          ] as const
        ).map(([k, label]) => (
          <div className="it dt" key={k}>
            <span>{label}</span>
            <input
              type="date"
              aria-label={label}
              value={f[`${k}Date`]}
              onChange={(e) => set(`${k}Date`, e.target.value)}
            />
            <input
              type="time"
              aria-label={label}
              value={f[`${k}Time`]}
              onChange={(e) => set(`${k}Time`, e.target.value)}
            />
          </div>
        ))}
      </div>
      <div className="g nt">
        {number("min", d.minPercent, undefined, <i>%</i>)}
        {number("max", d.maxItems, d.maxItemsNote)}
        {number("top", d.topPrice)}
        {number("places", d.topPlaces)}
      </div>
      <div className="g">
        <div className="it tall">
          <span>
            {d.tell}
            <small className="sub">{d.tellNote}</small>
          </span>
          <Switch on={f.tell} label={d.tell} onChange={(on) => set("tell", on)} />
        </div>
      </div>
      <div className="bar">
        <button
          className="pill blue"
          disabled={busy || !ok || (day !== null && !changed)}
          onClick={() => void save()}
        >
          {busy ? d.saving : d.save}
        </button>
      </div>
    </div>
  );
}

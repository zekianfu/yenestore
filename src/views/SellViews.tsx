import { useRef, useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { api } from "../lib/api";
import { useFormKey } from "../lib/form-key";
import { t } from "../lib/i18n";
import { tm } from "../lib/i18n-money";
import { allowLeave, useLeaveGuard } from "../lib/leave-guard";
import { useLoad } from "../lib/load";
import { amount, etb } from "../lib/money";
import {
  buyerBody,
  buyerReady,
  dueDay,
  noBuyer,
  type Buyer,
  type Due,
  dayShort,
  daysFrom,
  kept,
  weekday,
  type CreditData,
  type DayData,
  type PaidWith,
  type StockData,
  type StockItem,
} from "../lib/owner";
import { haptic, hapticNotify } from "../lib/telegram";
import { fromSantim, toSantim } from "../lib/variants";
import { Chev, Fab, Failed, ItemThumb, Loading, Notice, PageTitle } from "./common";
import { BuyerPicker, DuePicker } from "./CreditViews";
import { Field } from "./FormParts";
import { AmountBox, Row, Seg } from "./MoneyParts";

const words = (e: unknown) => (e instanceof Error ? e.message : t().errSomething);
/** An amount that may be left empty or be 0 (a discount, what was paid at once). */
const orZero = (text: string): number | null => (/^[\s0.,]*$/.test(text) ? 0 : toSantim(text));

const matches = (i: StockItem, q: string) =>
  [i.name, ...i.options].join(" ").toLowerCase().includes(q.trim().toLowerCase());
const fullName = (i: StockItem) => [i.name, ...i.options].join(" · ");

function Find({ q, setQ, label }: { q: string; setQ: (q: string) => void; label: string }) {
  return (
    <label className="search">
      <Icon name="search" size={17} />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={label}
        aria-label={label}
        enterKeyHint="search"
        maxLength={60}
      />
    </label>
  );
}

// ── Sale in the shop ─────────────────────────────────────────

type Pay = "cash" | "telebirr" | "split" | "credit";

export function SellView({
  code,
  nav,
  ask,
  credit,
}: {
  code: string;
  nav: Nav;
  /** Cars, rentals, houses: one listing is one thing, so stock isn't counted. */
  ask: boolean;
  credit?: boolean;
}) {
  const m = tm();
  const w = t();
  const stock = useLoad(() => api<StockData>(`/manage/${code}/stock`), [code]);
  const book = useLoad(() => api<CreditData>(`/manage/${code}/credit`), [code]);
  const [q, setQ] = useState("");
  const [qty, setQty] = useState<Map<number, number>>(new Map());
  const [discount, setDiscount] = useState("");
  const [pay, setPay] = useState<Pay>(credit ? "credit" : "cash");
  const [part, setPart] = useState("");
  const [buyer, setBuyer] = useState<Buyer>(noBuyer);
  const [due, setDue] = useState<Due>("week");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One key for this sale: pressing Save again after a lost answer never saves it twice.
  const key = useRef(crypto.randomUUID());
  useLeaveGuard(!busy && qty.size > 0);
  if (stock.error && !stock.data) return <Failed text={stock.error} retry={stock.reload} />;
  if (!stock.data) return <Loading />;
  const items = stock.data.items;
  const limit = (i: StockItem) => (ask ? 1000 : i.left);
  const lines = items.filter((i) => qty.has(i.variantId));
  const set = (i: StockItem, n: number) => {
    haptic("light");
    // A changed basket is another sale.
    key.current = crypto.randomUUID();
    setQty((old) => {
      const next = new Map(old);
      if (n <= 0) next.delete(i.variantId);
      else next.set(i.variantId, Math.min(n, limit(i), 1000));
      return next;
    });
  };
  const shown = (
    q.trim()
      ? items.filter((i) => matches(i, q))
      : [...items].filter((i) => limit(i) > 0).sort((a, b) => b.sold30 - a.sold30)
  )
    .filter((i) => !qty.has(i.variantId))
    .slice(0, q.trim() ? 20 : 8);

  const subtotal = lines.reduce((n, i) => n + i.priceSantim * qty.get(i.variantId)!, 0);
  const off = orZero(discount);
  const total = subtotal - (off ?? 0);
  // In a split or credit sale only one amount is typed; the rest is worked out, so it always adds up.
  const now = orZero(part);
  const rest = now === null ? null : total - now;
  const payOk =
    pay === "cash" ||
    pay === "telebirr" ||
    (rest !== null && rest > 0 && (pay === "credit" ? buyerReady(buyer) : now! > 0));
  const ready = lines.length > 0 && off !== null && total > 0 && payOk;

  const save = async () => {
    setBusy(true);
    setError(null);
    const paid =
      pay === "cash"
        ? { cashSantim: total, telebirrSantim: 0, creditSantim: 0 }
        : pay === "telebirr"
          ? { cashSantim: 0, telebirrSantim: total, creditSantim: 0 }
          : pay === "split"
            ? { cashSantim: now!, telebirrSantim: rest!, creditSantim: 0 }
            : { cashSantim: now!, telebirrSantim: 0, creditSantim: rest! };
    try {
      await api(`/manage/${code}/sales`, {
        body: {
          clientKey: key.current,
          items: lines.map((i) => ({ variantId: i.variantId, qty: qty.get(i.variantId)! })),
          discountSantim: off,
          totalSantim: total,
          ...paid,
          ...(pay === "credit" ? { person: buyerBody(buyer), dueDay: dueDay(due) } : {}),
        },
      });
      hapticNotify("success");
      allowLeave();
      nav.back();
    } catch (e) {
      hapticNotify("error");
      setError(words(e));
      setBusy(false);
      // The stock or a price changed meanwhile: show what is true now.
      stock.reload();
    }
  };

  return (
    <div className="app own" style={{ paddingBottom: 120 }}>
      <PageTitle text={m.saleInShop} />
      {error && <Notice text={error} error />}
      <Find q={q} setQ={setQ} label={m.findItem} />
      {lines.length > 0 && (
        <>
          <div className="gl">{m.thisSale}</div>
          <div className="g">
            {lines.map((i) => {
              const n = qty.get(i.variantId)!;
              return (
                <div className="it tall" key={i.variantId}>
                  <ItemThumb src={i.photo} />
                  <span>
                    {fullName(i)}
                    <small className="sub">
                      {amount(i.priceSantim)}
                      {!ask && ` · ${m.nLeft(i.left)}`}
                    </small>
                  </span>
                  <div className="qtyr">
                    <button aria-label={`${w.remove} ${fullName(i)}`} onClick={() => set(i, n - 1)}>
                      −
                    </button>
                    <b>{n}</b>
                    <button
                      aria-label={`${m.add} ${fullName(i)}`}
                      disabled={n >= limit(i)}
                      onClick={() => set(i, n + 1)}
                    >
                      +
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
      {(q.trim() || lines.length === 0) && (
        <>
          {!q.trim() && shown.length > 0 && <div className="gl">{m.sellOften}</div>}
          {shown.length === 0 ? (
            <p className="empty">{m.noItems}</p>
          ) : (
            <div className="g">
              {shown.map((i) => (
                <button
                  className="it tall"
                  key={i.variantId}
                  disabled={limit(i) <= 0}
                  onClick={() => {
                    set(i, 1);
                    setQ("");
                  }}
                >
                  <ItemThumb src={i.photo} />
                  <span>
                    {fullName(i)}
                    <small className="sub">{amount(i.priceSantim)}</small>
                  </span>
                  {ask ? null : i.left > 0 ? (
                    <em>{m.nLeft(i.left)}</em>
                  ) : (
                    <span className="cap2 no">{w.soldOut}</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {lines.length > 0 && !q.trim() && (
        <>
          <div className="g">
            <div className="it">
              <label htmlFor="s-off">{m.discountRow}</label>
              <input
                id="s-off"
                className="right"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
              />
            </div>
            <Row label={m.total} value={etb(Math.max(total, 0))} strong />
          </div>
          <div className="gl">{m.paidWith}</div>
          <Seg
            value={pay}
            onPick={(p) => {
              setPay(p);
              setPart("");
            }}
            options={[
              { id: "cash", label: m.paidWithName.cash! },
              { id: "telebirr", label: m.paidWithName.telebirr! },
              { id: "split", label: m.paidWithName.split! },
              { id: "credit", label: m.onCredit },
            ]}
          />
          {(pay === "split" || pay === "credit") && (
            <div className="g">
              <div className="it">
                <label htmlFor="s-part">{pay === "split" ? m.paidWithName.cash : m.paidNow}</label>
                <input
                  id="s-part"
                  className="right"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  value={part}
                  onChange={(e) => setPart(e.target.value)}
                />
              </div>
              <Row
                label={pay === "split" ? m.paidWithName.telebirr! : m.onCredit}
                value={rest !== null && rest >= 0 ? amount(rest) : "–"}
              />
            </div>
          )}
          {pay === "credit" && (
            <>
              <BuyerPicker people={book.data?.people ?? []} value={buyer} onPick={setBuyer} />
              <DuePicker value={due} onPick={setDue} />
            </>
          )}
          {!ask && <p className="foot">{m.saleNote}</p>}
        </>
      )}
      <div className="bar col">
        <button className="pill blue" disabled={!ready || busy} onClick={() => void save()}>
          {busy ? w.loading : m.saveSale(etb(Math.max(total, 0)))}
        </button>
      </div>
    </div>
  );
}

// ── Close the day ────────────────────────────────────────────

export function DayView({ code, nav }: { code: string; nav: Nav }) {
  const m = tm();
  const w = t();
  const page = useLoad(() => api<DayData>(`/manage/${code}/day`), [code]);
  const [opening, setOpening] = useState<string | null>(null);
  const [counted, setCounted] = useState("");
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useLeaveGuard(!busy && (counted !== "" || why !== ""));
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const d = page.data;
  if (!d) return <Loading />;
  const openText =
    opening ??
    (d.closed?.openingSantim || d.now.openingSantim
      ? fromSantim(d.closed?.openingSantim ?? d.now.openingSantim)
      : "");
  const open = orZero(openText);
  const should =
    open === null
      ? null
      : open + d.now.cashOrdersSantim + d.now.cashSalesSantim + d.now.cashCreditSantim - d.now.paidOutSantim;
  const have = counted.trim() === "" ? null : orZero(counted);
  const diff = have === null || should === null ? null : have - should;
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/manage/${code}/day`, {
        body: { openingSantim: open, expectedSantim: should, countedSantim: have, note: why || null },
      });
      hapticNotify("success");
      allowLeave();
      nav.back();
    } catch (e) {
      hapticNotify("error");
      setError(words(e));
      setBusy(false);
      page.reload();
    }
  };
  const diffWords = (santim: number) =>
    santim === 0 ? m.matches : santim < 0 ? m.shortBy(etb(-santim)) : m.overBy(etb(santim));
  return (
    <div className="app own" style={{ paddingBottom: 120 }}>
      <PageTitle text={m.closeTheDay} />
      {error && <Notice text={error} error />}
      {d.closed && <Notice text={`${m.closeDayDone} ${diffWords(d.closed.diffSantim)}.`} />}
      <div className="gl first">{m.shouldBeThere}</div>
      <div className="g">
        <div className="it">
          <label htmlFor="d-open">{m.inDrawer}</label>
          <input
            id="d-open"
            className="right"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={openText}
            onChange={(e) => setOpening(e.target.value)}
          />
        </div>
        <Row label={m.cashFromOrders} value={`+ ${amount(d.now.cashOrdersSantim)}`} />
        <Row label={m.cashShopSales} value={`+ ${amount(d.now.cashSalesSantim)}`} />
        {d.now.cashCreditSantim !== 0 && (
          <Row label={m.creditInCash} value={`+ ${amount(d.now.cashCreditSantim)}`} />
        )}
        <Row label={m.paidOut} value={`− ${amount(d.now.paidOutSantim)}`} />
        <Row label={m.shouldBe} value={should === null ? "–" : amount(should)} strong />
      </div>
      <p className="foot">
        {m.drawerNote}
        {d.now.lastDay &&
          d.now.lastDay !== daysFrom(d.today, -1) &&
          ` ${m.sinceDay(dayShort(d.now.lastDay))}`}
      </p>
      <div className="gl">{m.countIt}</div>
      <AmountBox label={m.countIt} value={counted} onChange={setCounted} />
      {diff !== null && (
        <div className="g">
          <div className="it">
            <span>{diffWords(diff)}</span>
            {diff === 0 && (
              <b className="okmark">
                <Icon name="check" size={18} stroke={2.6} />
              </b>
            )}
          </div>
        </div>
      )}
      {diff !== null && diff !== 0 && (
        <div className="fqs fq-tight">
          <Field label={m.why} optional htmlFor="d-why">
            <input
              id="d-why"
              className="fq-in"
              maxLength={200}
              value={why}
              placeholder={m.whyHint}
              onChange={(e) => setWhy(e.target.value)}
            />
          </Field>
        </div>
      )}
      {d.earlier.length > 0 && (
        <>
          <div className="gl">{m.earlierDays}</div>
          <div className="g">
            {d.earlier.map((c) => (
              <Row
                key={c.day}
                label={dayShort(c.day)}
                sub={[diffWords(c.diffSantim), c.note, c.closedByName && `${m.closedBy} ${c.closedByName}`]
                  .filter(Boolean)
                  .join(" · ")}
                value={amount(c.countedSantim)}
              />
            ))}
          </div>
        </>
      )}
      <div className="bar col">
        <button
          className="pill blue"
          disabled={busy || have === null || should === null}
          onClick={() => void save()}
        >
          {busy ? w.loading : d.closed ? m.countAgain : m.closeDayButton(weekday(d.today, "long"))}
        </button>
      </div>
    </div>
  );
}

// ── Stock ────────────────────────────────────────────────────

export type StockShow = "all" | "low" | "slow";

export function StockView({ code, show: first, nav }: { code: string; show: StockShow; nav: Nav }) {
  const m = tm();
  const w = t();
  const page = useLoad(() => api<StockData>(`/manage/${code}/stock`), [code]);
  const [show, setShow] = useState<StockShow>(first);
  const [q, setQ] = useState("");
  const [many, setMany] = useState(60);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const d = page.data;
  if (!d) return <Loading />;
  const list = d.items.filter((i) => (show === "all" || i[show]) && matches(i, q));
  const under = (i: StockItem) => {
    const sell = amount(i.priceSantim);
    if (show === "slow") return m.sold30(i.sold30);
    if (i.costSantim === undefined) return m.sellsOnly(sell);
    if (i.costSantim === null) return `${m.sellsOnly(sell)} · ${m.costMissing}`;
    const k = kept(i.priceSantim, i.costSantim);
    return `${m.costsSells(amount(i.costSantim), sell)}\n${
      k.santim < 0 ? m.youLose(amount(-k.santim)) : m.youKeep(amount(k.santim), k.pct)
    }`;
  };
  return (
    <div className="app own">
      <PageTitle text={m.stock} />
      <div className="tiles">
        {d.worth.paidSantim !== undefined && (
          <div>
            <small>{m.youPaid}</small>
            <b>{amount(d.worth.paidSantim)}</b>
          </div>
        )}
        <div>
          <small>{m.sellsFor}</small>
          <b>{amount(d.worth.sellSantim)}</b>
        </div>
      </div>
      <Seg
        value={show}
        onPick={setShow}
        options={[
          { id: "all", label: w.all },
          { id: "low", label: m.runningOut },
          { id: "slow", label: m.notSelling },
        ]}
      />
      {d.items.length > 12 && <Find q={q} setQ={setQ} label={m.findItem} />}
      {list.length === 0 ? (
        <p className="empty">{m.noItems}</p>
      ) : (
        <div className="g">
          {list.slice(0, many).map((i) => (
            <button
              className="it tall"
              key={i.variantId}
              disabled={!d.canEdit}
              onClick={() => {
                haptic();
                nav.go({ name: "manageStockItem", code, id: i.variantId });
              }}
            >
              <ItemThumb src={i.photo} />
              <span>
                {fullName(i)}
                <small className="sub pre">{under(i)}</small>
              </span>
              {i.left === 0 ? (
                <span className="cap2 no">{w.soldOut}</span>
              ) : i.low ? (
                <span className="cap2 wa">{m.nLeft(i.left)}</span>
              ) : (
                <em>{i.left}</em>
              )}
              {d.canEdit && <Chev />}
            </button>
          ))}
          {list.length > many && (
            <button className="it" onClick={() => setMany(many + 60)}>
              <span className="a-ink">{w.showMore}</span>
            </button>
          )}
        </div>
      )}
      {d.seesProfit && <p className="foot">{m.costPrivate}</p>}
      {d.canEdit && <Fab label={m.stockArrived} onClick={() => nav.go({ name: "manageStockItem", code })} />}
    </div>
  );
}

/** One item: pieces that arrived, and what one costs. Without an item, it is chosen first. */
export function StockItemView({ code, id, nav }: { code: string; id?: number; nav: Nav }) {
  const m = tm();
  const w = t();
  const page = useLoad(() => api<StockData>(`/manage/${code}/stock`), [code]);
  const [picked, setPicked] = useState<number | null>(id ?? null);
  const [q, setQ] = useState("");
  const [qty, setQty] = useState("");
  const [unit, setUnit] = useState("");
  const [paid, setPaid] = useState<PaidWith | "no">("cash");
  const [cost, setCost] = useState<string | null>(null);
  const key = useFormKey();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useLeaveGuard(!busy && (qty !== "" || unit !== "" || cost !== null));
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const d = page.data;
  if (!d) return <Loading />;
  const item = d.items.find((i) => i.variantId === picked);
  if (!item)
    return (
      <div className="app own">
        <PageTitle text={m.stockArrived} />
        <Find q={q} setQ={setQ} label={m.findItem} />
        <div className="gl">{m.whichItem}</div>
        <div className="g">
          {d.items
            .filter((i) => matches(i, q))
            .slice(0, 40)
            .map((i) => (
              <Row
                key={i.variantId}
                left={<ItemThumb src={i.photo} />}
                label={fullName(i)}
                value={i.left}
                onClick={() => setPicked(i.variantId)}
              />
            ))}
        </div>
      </div>
    );
  const n = Number(qty || 0);
  const unitSantim = unit.trim() === "" ? null : orZero(unit);
  const costText = cost ?? (item.costSantim == null ? "" : fromSantim(item.costSantim));
  const costSantim = costText.trim() === "" ? null : orZero(costText);
  const costOk = costText.trim() === "" || costSantim !== null;
  const run = async (send: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await send();
      hapticNotify("success");
      allowLeave();
      nav.back();
    } catch (e) {
      hapticNotify("error");
      setError(words(e));
      setBusy(false);
    }
  };
  const arriving = n > 0;
  const save = () =>
    run(() =>
      arriving
        ? api(`/manage/${code}/stock/arrived`, {
            body: key.with({
              variantId: item.variantId,
              qty: n,
              ...(d.seesProfit && unitSantim !== null
                ? { unitCostSantim: unitSantim, paidWith: paid === "no" ? null : paid }
                : {}),
            }),
          })
        : api(`/manage/${code}/stock/costs`, {
            method: "PUT",
            body: { costs: [{ variantId: item.variantId, costSantim }] },
          }),
    );
  return (
    <div className="app own" style={{ paddingBottom: 120 }}>
      <PageTitle text={item.name} />
      {error && <Notice text={error} error />}
      <div className="g">
        <div className="it tall">
          <ItemThumb src={item.photo} />
          <span>
            {fullName(item)}
            <small className="sub">
              {m.nowInStock(item.onHand)} · {m.sold30(item.sold30)}
            </small>
          </span>
        </div>
      </div>
      <div className="gl">{m.stockArrived}</div>
      <div className="fqs fq-tight">
        <Field label={m.howManyCame} htmlFor="st-qty">
          <input
            id="st-qty"
            className="fq-in"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            placeholder="0"
            value={qty}
            onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))}
          />
        </Field>
        {d.seesProfit && arriving && (
          <Field label={m.costEach} optional htmlFor="st-unit" hint={m.costEachNote}>
            <input
              id="st-unit"
              className="fq-in"
              inputMode="decimal"
              autoComplete="off"
              placeholder="ETB"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
            />
          </Field>
        )}
      </div>
      {d.seesProfit && arriving && unitSantim !== null && unitSantim > 0 && (
        <>
          <div className="gl">
            {m.paidWith} · {etb(unitSantim * n)}
          </div>
          <Seg
            value={paid}
            onPick={setPaid}
            options={[
              ...(["cash", "telebirr", "bank"] as const).map((x) => ({ id: x, label: m.paidWithName[x]! })),
              { id: "no" as const, label: m.notPaid },
            ]}
          />
        </>
      )}
      {d.seesProfit && !arriving && (
        <>
          <div className="gl">{m.nowCosts}</div>
          <div className="fqs fq-tight">
            <Field label={m.itemCost} htmlFor="st-cost" hint={m.costPrivate}>
              <input
                id="st-cost"
                className="fq-in"
                inputMode="decimal"
                autoComplete="off"
                placeholder="ETB"
                value={costText}
                onChange={(e) => setCost(e.target.value)}
              />
            </Field>
          </div>
        </>
      )}
      <div className="bar col">
        <button
          className="pill blue"
          disabled={busy || (arriving ? unit.trim() !== "" && unitSantim === null : cost === null || !costOk)}
          onClick={() => void save()}
        >
          {busy ? w.loading : arriving ? w.save : d.seesProfit ? m.saveCost : w.save}
        </button>
      </div>
    </div>
  );
}

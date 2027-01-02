import { useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { CardPrice } from "../components/Price";
import { api } from "../lib/api";
import { stepAt, type Quote, type Step, type WholesaleItem, type WholesalePage } from "../lib/deals";
import { t } from "../lib/i18n";
import { tds } from "../lib/i18n-deals";
import { kindName, useKinds } from "../lib/kinds";
import { allowLeave, useLeaveGuard } from "../lib/leave-guard";
import { useLoad } from "../lib/load";
import { amount, etb } from "../lib/money";
import { haptic, hapticNotify } from "../lib/telegram";
import { fromSantim, toSantim } from "../lib/variants";
import { Failed, ItemThumb, Loading, Notice, PageTitle } from "./common";
import { Switch } from "./DeliveryView";
import { ItemCard } from "./MarketViews";
import { Row } from "./MoneyParts";

/**
 * Wholesale prices, as design-renders-2027-01-01-six/5-wholesale.png draws them: the price for each
 * amount on the item page, "Add 5 and pay less" in the cart, the owner's steps and the public list.
 */

// ── Item page ────────────────────────────────────────────────

/** "1 to 9 · 1,200 | 10 to 49 · 1,050 | 50 or more · 900": tapping one takes that many. */
export function StepTable({
  steps,
  only,
  base,
  now,
  qty,
  onQty,
}: {
  steps: Step[];
  only: boolean;
  /** The normal price, which the steps are taken from. */
  base: number;
  /** What one costs below the first step: the normal price, or a deal's. */
  now: number;
  qty: number;
  onQty: (n: number) => void;
}) {
  const d = tds();
  const rows = [...(only ? [] : [{ qty: 1, offSantim: 0 }]), ...steps];
  const at = stepAt(rows, qty);
  return (
    <div className="amounts">
      {rows.map((s, i) => (
        <button
          key={s.qty}
          className={s === at ? "s" : ""}
          aria-pressed={s === at}
          onClick={() => {
            haptic();
            onQty(s.qty);
          }}
        >
          <small>{d.range(s.qty, rows[i + 1] ? rows[i + 1]!.qty - 1 : null)}</small>
          <b>{amount(Math.min(now, base - s.offSantim))}</b>
        </button>
      ))}
    </div>
  );
}

/** − 12 +, where the number can also be typed: nobody taps + fifty times. */
export function QtyStepper({
  qty,
  min,
  max,
  onQty,
}: {
  qty: number;
  min: number;
  max: number;
  onQty: (n: number) => void;
}) {
  const d = tds();
  const [typed, setTyped] = useState<string | null>(null);
  const set = (n: number) => onQty(Math.min(max, Math.max(min, n)));
  return (
    <div className="step big">
      <button aria-label="−" disabled={qty <= min} onClick={() => set(qty - 1)}>
        −
      </button>
      <input
        inputMode="numeric"
        aria-label={d.howMany}
        value={typed ?? String(qty)}
        maxLength={4}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const v = e.target.value.replace(/\D/g, "");
          setTyped(v);
          // While clearing the box to type another number, nothing changes yet.
          if (Number(v) >= Math.max(1, min)) set(Number(v));
        }}
        onBlur={() => {
          if (Number(typed) > 0) set(Number(typed));
          setTyped(null);
        }}
      />
      <button aria-label="+" disabled={qty >= max} onClick={() => set(qty + 1)}>
        +
      </button>
    </div>
  );
}

// ── Cart ─────────────────────────────────────────────────────

/** "Add 5 and pay less": one row for each item that is close to its next step. */
export function AddMoreRows({
  quote,
  onQty,
}: {
  quote: Quote;
  onQty: (variantId: number, qty: number) => void;
}) {
  const d = tds();
  const rows = new Map<string, Quote["lines"][number]>();
  for (const l of quote.lines) {
    if (!l.next) continue;
    // Colours that count together get one row: it adds to the one they have most of.
    const key = l.pieces > l.qty ? l.productPublicId : String(l.variantId);
    const has = rows.get(key);
    if (!has || l.qty > has.qty) rows.set(key, l);
  }
  const list = [...rows.values()].filter((l) => l.qty + l.next!.qty - l.pieces <= l.maxQty);
  if (!list.length) return null;
  return (
    <div className="g">
      {list.map((l) => {
        const more = l.next!.qty - l.pieces;
        return (
          <div className="it tall" key={l.variantId}>
            <div className="tile" style={{ background: "#34c759" }}>
              <Icon name="tag" size={18} />
            </div>
            <span>
              {d.addMore(more)}
              <small className="sub">
                {[
                  quote.lines.length > 1 ? l.productName : null,
                  l.pieces === l.qty
                    ? d.nCost(l.next!.qty, etb(l.next!.qty * l.next!.unitSantim))
                    : d.fromEach(l.next!.qty, etb(l.next!.unitSantim)),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </span>
            <button
              className="minipill"
              onClick={() => {
                haptic("medium");
                onQty(l.variantId, l.qty + more);
              }}
            >
              {d.add(more)}
            </button>
          </div>
        );
      })}
    </div>
  );
}

// ── The public list ──────────────────────────────────────────

interface ListPage {
  on: boolean;
  items: WholesaleItem[];
  types: Array<{ type: string; n: number }>;
  nextBefore: number | null;
}

export function WholesaleListView({ nav }: { nav: Nav }) {
  const d = tds();
  const kinds = useKinds();
  const [type, setType] = useState<string | null>(null);
  const load = (before?: number | null) =>
    api<ListPage>(
      `/market/wholesale?${new URLSearchParams({ ...(type ? { type } : {}), ...(before ? { before: String(before) } : {}) })}`,
    );
  const page = useLoad(() => load(), [type]);
  const [busy, setBusy] = useState(false);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const p = page.data;
  const more = async () => {
    setBusy(true);
    try {
      const next = await load(p!.nextBefore);
      page.setData({ ...next, items: [...p!.items, ...next.items] });
    } catch {
      // The button stays, to try again.
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="app plain">
      <PageTitle text={d.wholesale} />
      {!p ? (
        <Loading />
      ) : (
        <>
          {p.types.length > 1 && <KindChips types={p.types} type={type} onPick={setType} kinds={kinds} />}
          {p.items.length === 0 ? (
            <p className="empty">{p.on ? d.noWholesale : d.wholesaleOff}</p>
          ) : (
            <div className="grid">
              {p.items.map((i) => (
                <ItemCard
                  key={`${i.shop.code}/${i.publicId}`}
                  p={{ ...i, meta: null, atLeast: null }}
                  nav={nav}
                  price={<StepPrice i={i} />}
                />
              ))}
            </div>
          )}
          {p.nextBefore && (
            <button className="cx" disabled={busy} onClick={() => void more()}>
              {busy ? t().loading : d.more}
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** The lowest step's price, then from how many, and the step before it. */
function StepPrice({ i }: { i: WholesaleItem }) {
  const d = tds();
  const last = i.steps.at(-1)!;
  const before = i.steps.at(-2);
  return (
    <>
      <CardPrice p={{ priceFrom: last.unitSantim, priceTo: last.unitSantim }} />
      <div className="cm">
        {d.from(last.qty)}
        {before && ` · ${d.from(before.qty)}: ${amount(before.unitSantim)}`}
      </div>
    </>
  );
}

/** Kinds of shop that have something here, each with how many, "All" first. */
export function KindChips({
  types,
  type,
  onPick,
  kinds,
  count,
}: {
  types: Array<{ type: string; n: number }>;
  type: string | null;
  onPick: (t: string | null) => void;
  kinds: ReturnType<typeof useKinds>;
  /** "All · 86". */
  count?: number;
}) {
  const d = tds();
  return (
    <div className="chips">
      <button className={`chip${type === null ? " s" : ""}`} onClick={() => onPick(null)}>
        {count ? `${d.all} · ${count}` : d.all}
      </button>
      {types.map((k) => (
        <button key={k.type} className={`chip${type === k.type ? " s" : ""}`} onClick={() => onPick(k.type)}>
          {kindName(k.type, kinds)}
        </button>
      ))}
    </div>
  );
}

// ── The owner's page ─────────────────────────────────────────

type Typed = { qty: string; price: string };

export function WholesaleView({ code, id, nav }: { code: string; id: string; nav: Nav }) {
  const d = tds();
  const page = useLoad(() => api<WholesalePage>(`/manage/${code}/products/${id}/wholesale`), [code, id]);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const p = page.data;
  if (!p) return <Loading />;
  const same = p.lowSantim === p.highSantim;
  return (
    <div className="app own" style={{ paddingBottom: 120 }}>
      <PageTitle text={d.wholesalePrices} />
      <div className="g nt">
        <Row
          left={<ItemThumb src={p.item.photo} />}
          label={p.item.name}
          sub={[
            same ? etb(p.lowSantim) : `${etb(p.lowSantim)} – ${amount(p.highSantim)}`,
            p.costSantim !== null ? d.itCostYou(etb(p.costSantim)) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        />
      </div>
      {!p.takesOrders ? (
        <Notice text={d.asksOnly} />
      ) : !p.on ? (
        <Notice text={d.wholesaleOff} />
      ) : !p.allowed ? (
        <>
          <Notice text={d.wholesalePlan} />
          <div className="g">
            <button className="it" onClick={() => nav.go({ name: "manageBilling", code })}>
              <span className="a-ink">{d.seePlans}</span>
            </button>
          </div>
        </>
      ) : null}
      <StepsForm key={JSON.stringify(p.steps)} code={code} id={id} p={p} same={same} nav={nav} />
    </div>
  );
}

function StepsForm({
  code,
  id,
  p,
  same,
  nav,
}: {
  code: string;
  id: string;
  p: WholesalePage;
  same: boolean;
  nav: Nav;
}) {
  const d = tds();
  // With one price for every version a step is typed as its price, else as what it takes off.
  const start: Typed[] = p.steps.map((s) => ({
    qty: String(s.qty),
    price: fromSantim(same ? p.lowSantim - s.offSantim : s.offSantim),
  }));
  const [rows, setRows] = useState<Typed[]>(start.length ? start : [{ qty: "10", price: "" }]);
  const [together, setTogether] = useState(p.together);
  const [only, setOnly] = useState(p.only);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const now = JSON.stringify([rows.filter((r) => r.price || start.length), together, only]);
  const [first] = useState(now);
  useLeaveGuard(!busy && now !== first);
  const canOn = p.on && p.allowed && p.takesOrders;
  const change = p.canChange && (canOn || p.steps.length > 0);
  const set = (i: number, k: keyof Typed, v: string) =>
    setRows(rows.map((r, n) => (n === i ? { ...r, [k]: v } : r)));
  const offOf = (r: Typed) => {
    const v = toSantim(r.price);
    return v === null ? null : same ? p.lowSantim - v : v;
  };
  const smallest = Number(rows[0]?.qty) || null;

  const save = async () => {
    setError(null);
    // A row left empty is simply not a step.
    const filled = rows.filter((r) => r.price.trim());
    const steps = filled.map((r) => ({ qty: Number(r.qty), offSantim: offOf(r) }));
    if (steps.some((s) => s.offSantim === null || !Number.isInteger(s.qty) || s.qty < 2))
      return setError(d.stepsWrong);
    if (
      steps.some(
        (s, i) => s.offSantim! <= (steps[i - 1]?.offSantim ?? 0) || s.qty <= (steps[i - 1]?.qty ?? 1),
      )
    )
      return setError(d.stepsOrder);
    setBusy(true);
    try {
      await api(`/manage/${code}/products/${id}/wholesale`, {
        method: "PUT",
        // The price these steps were made for: if it changed meanwhile the server says so.
        body: { steps, together, only: only && steps.length > 0, lowSantim: p.lowSantim },
      });
      hapticNotify("success");
      allowLeave();
      nav.back();
    } catch (e) {
      hapticNotify("error");
      setError(e instanceof Error ? e.message : t().errSomething);
      setBusy(false);
    }
  };

  return (
    <>
      {error && <Notice text={error} error />}
      <div className="gl">{d.steps}</div>
      <div className="g">
        {rows.map((r, i) => {
          const off = offOf(r);
          const keep = p.costSantim !== null && off !== null ? p.lowSantim - off - p.costSantim : null;
          return (
            <div className="it tall stp" key={i}>
              <span>
                <label className="stp-q">
                  {d.from(0).split("0")[0]}
                  <input
                    inputMode="numeric"
                    aria-label={d.pieces}
                    value={r.qty}
                    maxLength={4}
                    disabled={!change}
                    onChange={(e) => set(i, "qty", e.target.value.replace(/\D/g, ""))}
                  />
                  {d.from(0).split("0")[1]}
                </label>
                <small className={`sub${keep !== null && keep < 0 ? " red-text" : ""}`}>
                  {keep === null
                    ? same
                      ? d.priceEach
                      : d.lessEach
                    : keep < 0
                      ? d.youLose(etb(-keep))
                      : d.youKeep(etb(keep))}
                </small>
              </span>
              <input
                className="inbox"
                inputMode="decimal"
                aria-label={same ? d.priceEach : d.lessEach}
                value={r.price}
                placeholder="—"
                maxLength={12}
                disabled={!change}
                onChange={(e) => set(i, "price", e.target.value.replace(/[^\d.,]/g, ""))}
              />
              {change && (rows.length > 1 || start.length > 0) && (
                <button
                  className="stp-x"
                  aria-label={d.removeStep}
                  onClick={() => setRows(rows.filter((_, n) => n !== i))}
                >
                  ×
                </button>
              )}
            </div>
          );
        })}
        {change && rows.length < 4 && (
          <button
            className="it"
            onClick={() =>
              setRows([...rows, { qty: String((Number(rows.at(-1)?.qty) || 5) * 2), price: "" }])
            }
          >
            <span className="a-ink">{d.addStep}</span>
          </button>
        )}
      </div>
      {!same && <p className="gl tight">{d.lessEachNote}</p>}
      <div className="g">
        {p.versions > 1 && (
          <div className="it tall">
            <span>
              {d.together}
              <small className="sub">{d.togetherNote}</small>
            </span>
            <Switch on={together} label={d.together} disabled={!change} onChange={setTogether} />
          </div>
        )}
        <div className="it tall">
          <span>
            {d.only}
            <small className="sub">{d.onlyNote(smallest ?? 2)}</small>
          </span>
          <Switch on={only} label={d.only} disabled={!change} onChange={setOnly} />
        </div>
      </div>
      <p className="gl tight">{d.stepsNote}</p>
      {change && (
        <div className="bar">
          <button className="pill blue" disabled={busy || now === first} onClick={() => void save()}>
            {busy ? d.saving : d.save}
          </button>
        </div>
      )}
    </>
  );
}

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Nav } from "../App";
import { ProductArt } from "../components/Icon";
import { api, apiFile } from "../lib/api";
import { t } from "../lib/i18n";
import { td } from "../lib/i18n-desk";
import { useLoad, useRefresh } from "../lib/load";
import { amount } from "../lib/money";
import { kept, type StockData, type StockItem } from "../lib/owner";
import {
  inGroups,
  newPrice,
  planFile,
  readFile,
  santimOf,
  withoutStock,
  type FilePlan,
  type PriceRule,
  type SheetChange,
} from "../lib/sheet";
import { Failed, Loading, Notice } from "./common";
import { DeskButton, DeskDialog, DeskHead } from "./ComputerViews";
import { Switch } from "./DeliveryView";
import { Seg } from "./MoneyParts";

const words = (e: unknown) => (e instanceof Error ? e.message : t().errSomething);
const fullName = (i: StockItem) => [i.name, ...i.options].join(" · ");
const send = (code: string, changes: SheetChange[]) =>
  api(`/manage/${code}/sheet`, { method: "PUT", body: { changes }, timeoutMs: 30_000 });
/** How many changes, and new items, one request may carry. */
const GROUP = 200;
const NEW_GROUP = 100;

type Column = "price" | "cost" | "stock";
type Tab = "all" | "low" | "hidden";

/** Products at a desk: every price, cost and stock number can be changed where it stands. */
export function DeskProductsView({ code, nav, ask }: { code: string; nav: Nav; ask: boolean }) {
  const d = td();
  const page = useLoad(() => api<StockData>(`/manage/${code}/stock`), [code]);
  useRefresh(page.reload, 60_000);
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [many, setMany] = useState(100);
  const [open, setOpen] = useState<"prices" | "excel" | null>(null);
  const [note, setNote] = useState<{ text: string; error?: boolean; undo?: SheetChange } | null>(null);
  const grid = useRef<HTMLTableElement>(null);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const data = page.data;
  if (!data) return <Loading />;
  const find = q.trim().toLowerCase();
  const list = data.items.filter(
    (i) =>
      (tab === "all" || (tab === "low" ? i.low : !i.shown)) &&
      (!find || fullName(i).toLowerCase().includes(find)),
  );
  const put = (id: number, c: Partial<StockItem>) =>
    page.setData((x) => x && { ...x, items: x.items.map((i) => (i.variantId === id ? { ...i, ...c } : i)) });

  /** Shown at once; put back if the server says no. */
  const change = async (i: StockItem, c: SheetChange, text: string, undo?: SheetChange) => {
    const back = {
      priceSantim: i.priceSantim,
      wasPriceSantim: i.wasPriceSantim,
      costSantim: i.costSantim,
      onHand: i.onHand,
      left: i.left,
    };
    put(i.variantId, {
      ...(c.priceSantim === undefined
        ? {}
        : {
            priceSantim: c.priceSantim,
            // As on the server: a crossed-out price goes once the price reaches it.
            wasPriceSantim:
              i.wasPriceSantim !== null && i.wasPriceSantim > c.priceSantim ? i.wasPriceSantim : null,
          }),
      ...(c.costSantim === undefined ? {} : { costSantim: c.costSantim }),
      ...(c.onHand === undefined ? {} : { onHand: c.onHand, left: Math.max(0, c.onHand - i.held) }),
    });
    setNote(null);
    try {
      await send(code, [c]);
      setNote({ text: d.saved(text), undo });
    } catch (e) {
      put(i.variantId, back);
      setNote({ text: `${fullName(i)}: ${words(e)}`, error: true });
      page.reload();
    }
  };
  /** `seen` is what the box showed when it was opened: a sale made since then isn't undone. */
  const save = (i: StockItem, column: Column, n: number | null, seen: number | null) => {
    const id = i.variantId;
    const say = (from: string, to: string) => `${fullName(i)} ${from} → ${to}`;
    if (column === "stock") {
      if (n === null || n === i.onHand) return;
      return void change(
        i,
        { variantId: id, onHand: n, onHandSeen: seen ?? i.onHand },
        say(String(i.onHand), String(n)),
        { variantId: id, onHand: i.onHand, onHandSeen: n },
      );
    }
    const santim = n === null ? null : Math.round(n * 100);
    if (column === "price") {
      if (!santim || santim === i.priceSantim) return;
      return void change(
        i,
        { variantId: id, priceSantim: santim },
        say(amount(i.priceSantim), amount(santim)),
        {
          variantId: id,
          priceSantim: i.priceSantim,
          ...(i.wasPriceSantim !== null && i.wasPriceSantim > i.priceSantim
            ? { wasPriceSantim: i.wasPriceSantim }
            : {}),
        },
      );
    }
    const was = i.costSantim ?? null;
    if (santim === was) return;
    void change(
      i,
      { variantId: id, costSantim: santim },
      say(was === null ? "–" : amount(was), santim === null ? "–" : amount(santim)),
      { variantId: id, costSantim: was },
    );
  };
  const undo = async (c: SheetChange) => {
    setNote(null);
    try {
      await send(code, [c]);
    } catch (e) {
      setNote({ text: words(e), error: true });
    }
    page.reload();
  };
  const show = async (i: StockItem, shown: boolean) => {
    const all = (on: boolean) =>
      page.setData(
        (x) =>
          x && { ...x, items: x.items.map((y) => (y.publicId === i.publicId ? { ...y, shown: on } : y)) },
      );
    all(shown);
    setNote(null);
    try {
      await api(`/manage/${code}/sheet/shown`, { method: "PUT", body: { publicId: i.publicId, shown } });
    } catch (e) {
      all(!shown);
      setNote({ text: `${i.name}: ${words(e)}`, error: true });
    }
  };
  /** Enter and the arrows go to the same box of the next line. */
  const go = (row: number, column: Column) =>
    grid.current?.querySelector<HTMLInputElement>(`[data-at="${row}:${column}"]`)?.focus();
  const costs = data.seesProfit;
  const cell = (i: StockItem, row: number, column: Column, value: number | null) =>
    data.canEdit ? (
      <Cell
        at={`${row}:${column}`}
        label={`${fullName(i)}: ${{ price: d.price, cost: d.costsYou, stock: d.inStock }[column]}`}
        value={value}
        whole={column === "stock"}
        empty={column === "cost"}
        onSave={(n, seen) => save(i, column, n, seen)}
        onBad={() => setNote({ text: d.badNumber, error: true })}
        onMove={(by) => go(row + by, column)}
      />
    ) : value === null ? (
      "–"
    ) : (
      amount(value * 100)
    );

  return (
    <div className="pc-page">
      <DeskHead title={d.menu.products}>
        {data.canEdit && (
          <>
            <DeskButton label={d.fromExcel} onClick={() => setOpen("excel")} />
            <DeskButton label={d.together} disabled={list.length === 0} onClick={() => setOpen("prices")} />
            <DeskButton
              main
              label={`+ ${d.addProduct}`}
              onClick={() => nav.go({ name: "manageProduct", code })}
            />
          </>
        )}
      </DeskHead>
      <div className="pc-tools">
        <input
          type="search"
          placeholder={d.find}
          aria-label={d.find}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Seg
          value={tab}
          onPick={setTab}
          options={[
            { id: "all", label: d.all },
            ...(ask ? [] : [{ id: "low" as const, label: d.low }]),
            { id: "hidden", label: d.hidden },
          ]}
        />
        <span className="dim">{d.nItems(list.length)}</span>
      </div>
      <div className="pc-say" role="status">
        {note && (
          <p className={note.error ? "err" : ""}>
            {note.text}{" "}
            {note.undo && (
              <button className="lnk" onClick={() => void undo(note.undo!)}>
                {d.undo}
              </button>
            )}
          </p>
        )}
      </div>
      <section className="pc-pan">
        {list.length === 0 ? (
          <p className="dim">{t().noResults}</p>
        ) : (
          <table className="pc-table pc-sheet" ref={grid}>
            <thead>
              <tr>
                <th />
                <th>{d.item}</th>
                <th className="r">{d.price}</th>
                {costs && <th className="r">{d.costsYou}</th>}
                {costs && <th className="r">{d.youKeep}</th>}
                {!ask && <th className="r">{d.inStock}</th>}
                {!ask && <th className="r">{d.sold30}</th>}
                <th>{d.showing}</th>
              </tr>
            </thead>
            <tbody>
              {list.slice(0, many).map((i, row) => {
                const k = i.costSantim == null ? null : kept(i.priceSantim, i.costSantim);
                return (
                  <tr key={i.variantId} className={i.shown ? "" : "off"}>
                    <td>
                      <div className="minipic">
                        <ProductArt src={i.photo} type="general" size={22} />
                      </div>
                    </td>
                    <td>
                      <button
                        className="pc-name"
                        onClick={() => nav.go({ name: "manageProduct", code, id: i.publicId })}
                      >
                        {i.name}
                        {i.options.length > 0 && <small>{i.options.join(" · ")}</small>}
                      </button>
                    </td>
                    <td className="r">{cell(i, row, "price", i.priceSantim / 100)}</td>
                    {costs && (
                      <td className="r">
                        {cell(i, row, "cost", i.costSantim == null ? null : i.costSantim / 100)}
                      </td>
                    )}
                    {costs && (
                      <td className={`r${k && k.santim < 0 ? " bad" : ""}`}>
                        {k ? (
                          <>
                            {amount(k.santim)} <small>{k.pct}%</small>
                          </>
                        ) : (
                          <small>–</small>
                        )}
                      </td>
                    )}
                    {!ask && (
                      <td className="r">
                        <div className="pc-stock">
                          {i.left === 0 ? (
                            <span className="cap2 no">{d.soldOut}</span>
                          ) : i.low ? (
                            <span className="cap2 wa">{d.left(i.left)}</span>
                          ) : null}
                          {cell(i, row, "stock", i.onHand)}
                        </div>
                        {i.held > 0 && <small>{d.held(i.held)}</small>}
                      </td>
                    )}
                    {!ask && <td className="r">{i.sold30}</td>}
                    <td>
                      <Switch
                        on={i.shown}
                        label={`${i.name}: ${d.showing}`}
                        disabled={!data.canEdit || i.hiddenByYeneStore}
                        onChange={(on) => void show(i, on)}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {list.length > many && (
          <p className="pc-more">
            <button className="lnk" onClick={() => setMany(many + 100)}>
              {d.more}
            </button>
          </p>
        )}
      </section>
      <p className="pc-foot">{data.canEdit ? d.sheetNote : d.readOnly}</p>
      {open === "prices" && (
        <PricesDialog
          code={code}
          items={list}
          onClose={() => setOpen(null)}
          onDone={(n, error) => {
            setOpen(null);
            setNote({ text: [d.pricesDone(n), error].filter(Boolean).join(" "), error: Boolean(error) });
            page.reload();
          }}
        />
      )}
      {open === "excel" && (
        <ExcelDialog
          code={code}
          items={data.items}
          costs={costs}
          ask={ask}
          onClose={() => setOpen(null)}
          onSaved={page.reload}
        />
      )}
    </div>
  );
}

const show = (n: number | null) =>
  n === null ? "" : n.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** One number in the sheet. Saved by Enter or by leaving it; Escape puts the old one back. */
function Cell({
  at,
  label,
  value,
  whole,
  empty,
  onSave,
  onBad,
  onMove,
}: {
  at: string;
  label: string;
  value: number | null;
  whole: boolean;
  /** May be left empty (a cost nobody knows). */
  empty: boolean;
  onSave: (n: number | null, seen: number | null) => void;
  onBad: () => void;
  onMove: (by: 1 | -1) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const leave = useRef(false);
  // The number when the box was opened: it may change under the cursor when the page refreshes.
  const seen = useRef<number | null>(null);
  const commit = () => {
    const typed = text?.trim();
    setText(null);
    if (
      leave.current ||
      typed === undefined ||
      typed === (seen.current === null ? "" : String(seen.current))
    ) {
      leave.current = false;
      return;
    }
    if (typed === "") return empty ? onSave(null, seen.current) : onBad();
    const santim = santimOf(typed);
    const n = santim === null ? NaN : santim / 100;
    const ok = n <= (whole ? 1_000_000 : 1_000_000_000);
    if (!ok || (whole && !Number.isInteger(n)) || (!whole && !empty && n === 0)) return onBad();
    onSave(n, seen.current);
  };
  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      leave.current = true;
      e.currentTarget.blur();
    } else if (e.key === "Enter" || e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const box = e.currentTarget;
      const by = e.key === "ArrowUp" || (e.key === "Enter" && e.shiftKey) ? -1 : 1;
      onMove(by);
      // The last line has no next one: it is still saved.
      if (document.activeElement === box) box.blur();
    }
  };
  return (
    <input
      className="pc-cell"
      data-at={at}
      aria-label={label}
      inputMode="decimal"
      autoComplete="off"
      maxLength={14}
      value={text ?? show(value)}
      placeholder={empty ? "–" : undefined}
      onFocus={(e) => {
        seen.current = value;
        setText(value === null ? "" : String(value));
        const el = e.currentTarget;
        requestAnimationFrame(() => el.select());
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={keys}
    />
  );
}

// ── Changing prices together ─────────────────────────────────

function PricesDialog({
  code,
  items,
  onClose,
  onDone,
}: {
  code: string;
  items: StockItem[];
  onClose: () => void;
  /** `error`: some were saved before something went wrong. */
  onDone: (n: number, error?: string) => void;
}) {
  const d = td();
  const [rule, setRule] = useState<PriceRule>({ way: "up", by: "percent", amount: 0, round: 10 });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const on = { ...rule, amount: Number(text || 0) };
  const rows = on.amount > 0 ? items.map((i) => ({ i, to: newPrice(i.priceSantim, on) })) : [];
  const low = rows.filter((r) => r.to === null).length;
  const moved = rows.filter(
    (r): r is { i: StockItem; to: number } => r.to !== null && r.to !== r.i.priceSantim,
  );
  const save = async () => {
    setBusy(true);
    setError(null);
    let done = 0;
    try {
      for (const group of inGroups(moved, GROUP)) {
        await send(
          code,
          group.map((r) => ({ variantId: r.i.variantId, priceSantim: r.to })),
        );
        done += group.length;
      }
      onDone(done);
    } catch (e) {
      // Closed with how far it got, so nobody raises the same prices twice.
      if (done) return onDone(done, words(e));
      setError(words(e));
      setBusy(false);
    }
  };
  return (
    <DeskDialog title={d.together} onClose={() => !busy && onClose()}>
      <p className="dim">{d.togetherNote(d.nItems(items.length))}</p>
      {error && <Notice text={error} error />}
      <div className="pc-form">
        <Seg
          value={rule.way}
          onPick={(way) => setRule({ ...rule, way })}
          options={[
            { id: "up", label: d.raise },
            { id: "down", label: d.lower },
          ]}
        />
        <Seg
          value={rule.by}
          onPick={(by) => {
            // 1,000 birr is not 1,000 %.
            if (by !== rule.by) setText("");
            setRule({ ...rule, by });
          }}
          options={[
            { id: "percent", label: d.percent },
            { id: "etb", label: d.birr },
          ]}
        />
        <label>
          <span>{d.howMuch}</span>
          <input
            autoFocus
            inputMode="numeric"
            maxLength={7}
            value={text}
            placeholder="0"
            onChange={(e) => {
              const n = e.target.value.replace(/\D/g, "");
              // A price can't be lowered by all of itself.
              setText(rule.by === "percent" && Number(n) > 500 ? "500" : n);
            }}
          />
          <em>{rule.by === "percent" ? "%" : d.etb}</em>
        </label>
        <label>
          <span>{d.roundTo}</span>
          <select value={rule.round} onChange={(e) => setRule({ ...rule, round: Number(e.target.value) })}>
            {[1, 5, 10, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n === 1 ? d.roundNo : d.roundN(n)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {moved.length > 0 && (
        <table className="pc-table">
          <thead>
            <tr>
              <th>{d.item}</th>
              <th className="r">{d.before}</th>
              <th className="r">{d.after}</th>
            </tr>
          </thead>
          <tbody>
            {moved.slice(0, 6).map((r) => (
              <tr key={r.i.variantId}>
                <td>{fullName(r.i)}</td>
                <td className="r">{amount(r.i.priceSantim)}</td>
                <td className="r">
                  <b>{amount(r.to)}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {moved.length > 6 && <p className="dim">{d.andMore(moved.length - 6)}</p>}
      {low > 0 && <p className="dim">{d.tooLow(low)}</p>}
      <div className="pc-acts">
        <DeskButton label={d.cancel} disabled={busy} onClick={onClose} />
        <DeskButton
          main
          label={busy ? d.changing : d.changeN(moved.length)}
          disabled={busy || moved.length === 0}
          onClick={() => void save()}
        />
      </div>
    </DeskDialog>
  );
}

// ── From Excel ───────────────────────────────────────────────

function ExcelDialog({
  code,
  items,
  costs,
  ask,
  onClose,
  onSaved,
}: {
  code: string;
  items: StockItem[];
  costs: boolean;
  ask: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const d = td();
  const file = useRef<HTMLInputElement>(null);
  const [plan, setPlan] = useState<FilePlan | null>(null);
  const [stock, setStock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ text: string; failed: string[] } | null>(null);
  // The list may be loaded again behind this window; the plan is made from the one it was read with.
  const shop = useRef(items);
  useEffect(() => {
    shop.current = items;
  });
  const read = async (f: File) => {
    setError(null);
    setDone(null);
    setPlan(null);
    let grid: string[][];
    try {
      grid = await readFile(f);
    } catch {
      return setError(d.cantRead);
    }
    const p = planFile(grid, shop.current, costs);
    if (!p) return setError(d.noHeads);
    setPlan(p);
  };
  const changes = plan ? (stock && !ask ? plan.changes : withoutStock(plan.changes)) : [];
  const save = async () => {
    if (!plan) return;
    setBusy(true);
    setError(null);
    let changed = 0;
    let added = 0;
    const failed: string[] = [];
    try {
      for (const group of inGroups(changes, GROUP)) {
        await send(code, group);
        changed += group.length;
      }
      for (const group of inGroups(plan.fresh, NEW_GROUP)) {
        const r = await api<{ done: Array<{ name: string; state: string; why?: string }> }>(
          `/manage/${code}/sheet/items`,
          { body: { items: group }, timeoutMs: 60_000 },
        );
        for (const x of r.done) {
          if (x.state === "added") added++;
          else if (x.state === "failed") failed.push(d.notAdded(x.name, x.why ?? ""));
        }
      }
      setDone({ text: changed + added ? d.excelDone(changed, added) : d.nothingNew, failed });
      setPlan(null);
    } catch (e) {
      setError(changed + added ? `${d.excelDone(changed, added)} ${words(e)}` : words(e));
      setPlan(null);
    } finally {
      setBusy(false);
      onSaved();
    }
  };
  const line = (label: string, n: number) =>
    n > 0 && (
      <div className="it">
        <span>{label}</span>
        <em>{n}</em>
      </div>
    );
  const nothing = plan && plan.changes.length === 0 && plan.fresh.length === 0;
  return (
    <DeskDialog title={d.fromExcel} onClose={() => !busy && onClose()}>
      <p className="dim">{d.excelHow}</p>
      {error && <Notice text={error} error />}
      {done && <Notice text={done.text} />}
      {done?.failed.map((f) => (
        <p className="dim" key={f}>
          {f}
        </p>
      ))}
      {plan && (
        <>
          {nothing ? (
            <Notice text={d.nothingNew} />
          ) : (
            <div className="g">
              {line(d.planPrices, plan.counts.price)}
              {line(d.planCosts, plan.counts.cost)}
              {line(d.planNew, plan.fresh.length)}
              {!ask && line(d.planStock, plan.counts.stock)}
              {!ask && plan.counts.stock > 0 && (
                <div className="it tall">
                  <span>
                    {d.alsoStock}
                    <small className="sub">{d.alsoStockNote}</small>
                  </span>
                  <Switch on={stock} label={d.alsoStock} onChange={setStock} />
                </div>
              )}
            </div>
          )}
          {plan.bad.length > 0 && (
            <div className="pc-bad">
              <b>
                {d.badLines}: {plan.bad.length}
              </b>
              <p>{d.badWhy}</p>
              <ul>
                {plan.bad.slice(0, 8).map((b) => (
                  <li key={b.line}>{d.badLine(b.line, b.name)}</li>
                ))}
              </ul>
              {plan.bad.length > 8 && <p>{d.andMore(plan.bad.length - 8)}</p>}
            </div>
          )}
        </>
      )}
      {!plan && <p className="dim">{d.excelKinds}</p>}
      <input
        ref={file}
        type="file"
        hidden
        accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void read(f);
          e.target.value = "";
        }}
      />
      <div className="pc-acts">
        <DeskButton
          main={Boolean(done)}
          label={done ? d.close : d.cancel}
          disabled={busy}
          onClick={onClose}
        />
        {!plan && !done && (
          <DeskButton
            label={d.takeOut}
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setError(null);
              apiFile(`/manage/${code}/sheet/file`, `${code}-items.xlsx`)
                .catch((e: unknown) => setError(words(e)))
                .finally(() => setBusy(false));
            }}
          />
        )}
        {plan && !nothing ? (
          <DeskButton
            main
            label={busy ? d.changing : d.save}
            disabled={busy || (changes.length === 0 && plan.fresh.length === 0)}
            onClick={() => void save()}
          />
        ) : done ? null : (
          <DeskButton main label={d.bringIn} disabled={busy} onClick={() => file.current?.click()} />
        )}
      </div>
    </DeskDialog>
  );
}

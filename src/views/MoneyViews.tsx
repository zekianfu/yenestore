import { useRef, useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { api, type Me } from "../lib/api";
import { tm } from "../lib/i18n-money";
import { ts } from "../lib/i18n-sell";
import { useFormKey } from "../lib/form-key";
import { t } from "../lib/i18n";
import { allowLeave, useLeaveGuard } from "../lib/leave-guard";
import { useLoad, useRefresh } from "../lib/load";
import { amount, etb } from "../lib/money";
import {
  CATEGORIES,
  changePct,
  dayOnly,
  dayShort,
  weekday,
  type Category,
  type EntryRow,
  type HomeData,
  type MoneyData,
  type MoneySettings,
  type PaidWith,
  type Period,
} from "../lib/owner";
import { uploadEntryReceipt } from "../lib/photo";
import { useRemembered } from "../lib/remember";
import { addisToday } from "../lib/report-dates";
import { askToMessage, haptic, hapticNotify } from "../lib/telegram";
import { toSantim } from "../lib/variants";
import { Chev, Fab, Failed, Loading, Notice, PageTitle } from "./common";
import { Switch } from "./DeliveryView";
import { Field, PhotoBox } from "./FormParts";
import { AmountBox, Ask, BigNumber, Choices, Row, Seg } from "./MoneyParts";

const minus = (santim: number) => `− ${amount(santim)}`;
const words = (e: unknown) => (e instanceof Error ? e.message : t().errSomething);

// ── Home ─────────────────────────────────────────────────────

/** The owner's first page: today's sales, the last 7 days, and what waits for them. */
export function ManageHomeView({
  code,
  me,
  nav,
  ask,
}: {
  code: string;
  me: Me;
  nav: Nav;
  /** An "ask the seller" shop has requests instead of orders, and no stock. */
  ask: boolean;
}) {
  const m = tm();
  const w = t();
  const home = useLoad(() => api<HomeData>(`/manage/${code}/home`), [code]);
  const asks = useLoad(() => api<{ questions: number; problems: number }>(`/manage/${code}/asks`), [code]);
  useRefresh(() => {
    home.reload();
    asks.reload();
  }, 30_000);
  const shop = me.shops.find((s) => s.code === code);
  if (home.error && !home.data) return <Failed text={home.error} retry={home.reload} />;
  const h = home.data;
  if (!h) return <Loading />;
  const sales = h.now.orders + h.now.shopSales;
  const max = Math.max(...h.days.map((d) => d.santim), 1);
  const questions = asks.data?.questions ?? 0;
  const problems = asks.data?.problems ?? 0;
  const waiting =
    questions + problems > 0 || h.newOrders > 0 || h.riding.count > 0 || h.low.count > 0 || h.late.people > 0;
  return (
    <div className="app own">
      <PageTitle text={shop?.name ?? m.homeTab} />
      {(shop?.status === "paused" || shop?.status === "closed") && (
        <button className="notice warn tap" onClick={() => nav.go({ name: "managePause", code })}>
          {shop.status === "closed" ? w.shopClosedBanner : w.shopPausedBanner}
        </button>
      )}
      <BigNumber
        label={m.salesTodayOn(dayShort(h.today))}
        santim={h.now.salesSantim}
        sub={
          sales === 0
            ? m.noSalesToday
            : m.nSales(sales) +
              (h.now.profitSantim === undefined ? "" : ` · ${m.profitRow} ${amount(h.now.profitSantim)}`)
        }
      >
        <div className="days7">
          {h.days.map((d) => {
            const today = d.day === h.today;
            return (
              <div
                key={d.day}
                className={today ? "on" : ""}
                aria-label={`${dayShort(d.day)}: ${etb(d.santim)}`}
              >
                {/* Every bar says its number, so none has to be guessed. */}
                <u>{d.santim ? compact(d.santim) : ""}</u>
                <i // The rest of the height is for the number above and the day under it.
                  style={{ height: `${Math.max(Math.round((d.santim / max) * 76), 2)}px` }}
                />
                <b>{weekday(d.day)}</b>
              </div>
            );
          })}
        </div>
      </BigNumber>
      <div className="duo">
        <button className="pill blue" onClick={() => nav.go({ name: "manageSell", code })}>
          + {m.saleInShop}
        </button>
        {h.canEdit && (
          <button
            className="pill grey"
            onClick={() => nav.go({ name: "manageEntry", code, kind: "expense" })}
          >
            + {m.expense}
          </button>
        )}
      </div>

      <div className="gl">{m.needsYou}</div>
      {waiting ? (
        <div className="g">
          {h.newOrders > 0 && (
            <Row
              icon="list"
              colour="#2a78c0"
              label={m.newToConfirm}
              value={h.newOrders}
              onClick={() => nav.replace({ name: "manage", code })}
            />
          )}
          {problems > 0 && (
            <Row
              icon="alert"
              colour="#ff3b30"
              label={ts().orderProblems}
              value={problems}
              onClick={() => nav.go({ name: "manageProblems", code })}
            />
          )}
          {questions > 0 && (
            <Row
              icon="chat"
              colour="#34c759"
              label={ts().questions}
              value={questions}
              onClick={() => nav.go({ name: "manageQuestions", code })}
            />
          )}
          {h.riding.count > 0 && (
            <Row
              icon="truck"
              colour="#ff9500"
              label={m.ridersBringing}
              sub={m.ordersOnWay(h.riding.count)}
              value={amount(h.riding.santim)}
              onClick={() => nav.replace({ name: "manage", code })}
            />
          )}
          {!ask && h.low.count > 0 && (
            <Row
              icon="box"
              colour="#ff3b30"
              label={m.runningOut}
              sub={h.low.names.join(", ")}
              value={h.low.count}
              onClick={() => nav.go({ name: "manageStock", code, show: "low" })}
            />
          )}
          {h.late.people > 0 && (
            <Row
              icon="book"
              colour="#5856d6"
              label={m.lateToPay}
              sub={`${h.late.name ?? ""} · ${etb(h.late.santim)}`}
              value={h.late.people}
              onClick={() => nav.go({ name: "manageCredit", code })}
            />
          )}
        </div>
      ) : (
        <p className="foot">{m.nothingWaiting}</p>
      )}

      <div className="g">
        <Row
          icon="lock"
          colour="#34c759"
          label={m.closeTheDay}
          sub={
            h.closedToday === null
              ? m.countCash
              : h.closedToday.diffSantim === 0
                ? m.dayClosedOk
                : m.dayClosedOff(etb(Math.abs(h.closedToday.diffSantim)), h.closedToday.diffSantim < 0)
          }
          onClick={() => nav.go({ name: "manageDay", code })}
        />
        {!h.canEdit && (
          <Row
            icon="book"
            colour="#5856d6"
            label={m.creditBook}
            onClick={() => nav.go({ name: "manageCredit", code })}
          />
        )}
      </div>
    </div>
  );
}

/** "4,850" stays whole; "12,400" → "12.4k" so seven numbers fit beside each other. */
function compact(santim: number): string {
  const n = santim / 100;
  if (n < 10_000) return amount(Math.round(n) * 100);
  return n < 1_000_000 ? `${Number((n / 1000).toFixed(1))}k` : `${Number((n / 1_000_000).toFixed(1))}M`;
}

// ── Money ────────────────────────────────────────────────────

interface Dates {
  period: Period;
  from: string;
  to: string;
}
const query = (d: Dates) =>
  d.period === "dates" ? `period=dates&from=${d.from}&to=${d.to}` : `period=${d.period}`;

function PeriodPicker({ value, onPick }: { value: Dates; onPick: (d: Dates) => void }) {
  const m = tm();
  const w = t();
  const today = addisToday();
  return (
    <>
      <Seg
        value={value.period}
        onPick={(period) => onPick({ ...value, period })}
        options={[
          { id: "today", label: w.today },
          { id: "week", label: m.week },
          { id: "month", label: w.thisMonth },
          { id: "dates", label: m.chooseDates },
        ]}
      />
      {value.period === "dates" && (
        <div className="g">
          {(["from", "to"] as const).map((side) => (
            <div className="it" key={side}>
              <label htmlFor={`d-${side}`}>{m[side]}</label>
              <input
                id={`d-${side}`}
                type="date"
                value={value[side]}
                max={today}
                onChange={(e) => e.target.value && onPick({ ...value, [side]: e.target.value })}
              />
            </div>
          ))}
        </div>
      )}
    </>
  );
}

const useDates = (code: string) =>
  useRemembered<Dates>(`manage:${code}:money`, {
    period: "month",
    from: `${addisToday().slice(0, 8)}01`,
    to: addisToday(),
  });

export function MoneyView({
  code,
  me,
  setMe,
  nav,
  ask,
}: {
  code: string;
  me: Me;
  setMe: (m: Me) => void;
  nav: Nav;
  ask: boolean;
}) {
  const m = tm();
  const w = t();
  const [dates, setDates] = useDates(code);
  const want = query(dates);
  const page = useLoad(
    async () => ({ want, ...(await api<MoneyData>(`/manage/${code}/money?${want}`)) }),
    [code, want],
  );
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const [sending, setSending] = useState(false);
  const owner = me.shops.find((s) => s.code === code)?.role === "owner";
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const d = page.data;
  if (!d) return <Loading />;
  const stale = d.want !== want;
  const x = d.now;
  const profit = d.seesProfit ? x.profitSantim! : null;
  const change = changePct(
    profit ?? x.salesSantim,
    d.seesProfit ? d.prev?.profitSantim : d.prev?.salesSantim,
  );
  const before = dates.period === "dates" ? "" : m.beforeLabel[dates.period];

  const sendExcel = async () => {
    setSending(true);
    setNote(null);
    try {
      // The bot can only send the file once it may write to you.
      if (!me.canMessage) {
        if (!(await askToMessage())) throw new Error(w.excelNeedsMessages);
        setMe({ ...me, canMessage: true });
      }
      await api(`/manage/${code}/money/excel?${want}`, { method: "POST", body: {} });
      hapticNotify("success");
      setNote({ text: m.excelOnWay });
    } catch (e) {
      hapticNotify("error");
      setNote({ text: words(e), error: true });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="app own">
      <PageTitle text={m.moneyTab} />
      <PeriodPicker value={dates} onPick={setDates} />
      {page.error && <Notice text={page.error} error />}
      {note && <Notice text={note.text} error={note.error} />}
      <div style={stale ? { opacity: 0.45 } : undefined} aria-busy={stale}>
        <BigNumber
          label={(profit === null ? m.salesLabel : m.profitLabel)[dates.period]}
          santim={profit ?? x.salesSantim}
          sub={
            change === null ? null : change === 0 ? (
              m.sameAs(before)
            ) : change > 0 ? (
              <b className="up">▲ {m.moreThan(change, before)}</b>
            ) : (
              <b className="down">▼ {m.lessThan(-change, before)}</b>
            )
          }
        />
        {(x.itemsNoCost ?? 0) > 0 && (
          <div className="notice warn">
            {m.noCostNote(x.itemsNoCost!)}{" "}
            <button className="lnk" onClick={() => nav.go({ name: "manageStock", code, show: "all" })}>
              {m.fillCosts}
            </button>
          </div>
        )}
        <div className="g">
          <Row label={m.salesRow} value={amount(x.salesSantim)} />
          {x.costSantim !== undefined && <Row label={m.itemsCostYou} value={minus(x.costSantim)} />}
          <Row label={m.expensesRow} value={minus(x.expensesSantim)} />
          {profit !== null && <Row label={m.profitRow} value={amount(profit)} strong />}
        </div>
        {profit !== null && <p className="foot">{m.profitNote}</p>}
        <div className="gl">{m.whereSales}</div>
        <div className="g">
          <Row
            icon="bag"
            colour="#2a78c0"
            label={m.yeneOrders}
            sub={m.nSales(x.orders)}
            value={amount(x.ordersSantim)}
          />
          <Row
            icon="shop"
            colour="#34c759"
            label={m.soldInShop}
            sub={m.nSales(x.shopSales)}
            value={amount(x.shopSalesSantim)}
          />
        </div>
        {x.byCategory.length > 0 && (
          <>
            <div className="gl">{m.whereSpent}</div>
            <div className="g">
              {x.byCategory.map((c) => (
                <Row key={c.category} label={m.category[c.category]} value={amount(c.santim)} />
              ))}
            </div>
          </>
        )}
      </div>
      <div className="gl">{m.more}</div>
      <div className="g">
        <Row
          icon="list"
          colour="#8e8e93"
          label={m.allEntries}
          onClick={() => nav.go({ name: "manageEntries", code })}
        />
        <Row
          icon="book"
          colour="#5856d6"
          label={m.creditBook}
          value={d.credit.owedSantim ? m.owedAmount(amount(d.credit.owedSantim)) : undefined}
          onClick={() => nav.go({ name: "manageCredit", code })}
        />
        {!ask && (
          <Row
            icon="box"
            colour="#ff9500"
            label={m.stockAndCosts}
            onClick={() => nav.go({ name: "manageStock", code, show: "all" })}
          />
        )}
        {d.seesProfit && (
          <button className="it" disabled={sending} onClick={() => void sendExcel()}>
            <div className="tile" style={{ background: "#34c759" }}>
              <Icon name="doc" size={18} />
            </div>
            <span>{sending ? w.loading : m.sendExcelMe}</span>
            <Chev />
          </button>
        )}
        {owner && (
          <Row
            icon="bell"
            colour="#ff2d55"
            label={m.moneySettings}
            onClick={() => nav.go({ name: "manageMessages", code })}
          />
        )}
      </div>
      <Fab label={m.add} aboveTabs onClick={() => nav.go({ name: "manageEntry", code, kind: "expense" })} />
    </div>
  );
}

// ── Adding an entry ──────────────────────────────────────────

export type EntryKind = "expense" | "sale" | "stock";

export function EntryView({ code, kind: first, nav }: { code: string; kind: EntryKind; nav: Nav }) {
  const m = tm();
  const w = t();
  const [kind, setKind] = useState<EntryKind>(first);
  const [value, setValue] = useState("");
  const [category, setCategory] = useState<Category | null>(null);
  const [day, setDay] = useState(addisToday());
  const [paid, setPaid] = useState<PaidWith>("cash");
  const [note, setNote] = useState("");
  const [monthly, setMonthly] = useState(false);
  const [photo, setPhoto] = useState<{ key: string; preview: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useLeaveGuard(!busy && (value !== "" || note !== "" || photo !== null));
  const santim = toSantim(value);
  const ready = santim !== null && (kind !== "expense" || category !== null);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setUploading(true);
    setError(null);
    try {
      const sent = await uploadEntryReceipt(code, f);
      setPhoto({ key: sent.key, preview: sent.preview });
    } catch (e) {
      setError(words(e));
    } finally {
      setUploading(false);
    }
  };
  const key = useFormKey();
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/manage/${code}/entries`, {
        body: key.with({
          kind,
          category: kind === "expense" ? category : null,
          amountSantim: santim,
          day,
          paidWith: paid,
          note: note || null,
          receiptKey: photo?.key ?? null,
          everyMonth: kind === "expense" && monthly,
        }),
      });
      hapticNotify("success");
      allowLeave();
      nav.back();
    } catch (e) {
      hapticNotify("error");
      setError(words(e));
      setBusy(false);
    }
  };

  return (
    <div className="app own" style={{ paddingBottom: 120 }}>
      <PageTitle text={kind === "expense" ? m.expense : kind === "sale" ? m.sale : m.boughtStock} />
      <Seg
        value={kind}
        onPick={setKind}
        options={[
          { id: "expense", label: m.expense },
          { id: "sale", label: m.sale },
          { id: "stock", label: m.boughtStock },
        ]}
      />
      {error && <Notice text={error} error />}
      <AmountBox label={m.howMuch} value={value} onChange={setValue} focus />
      {kind === "expense" ? (
        <>
          <div className="gl">{m.whatFor}</div>
          <div className="g">
            <Choices
              value={category}
              onPick={setCategory}
              options={CATEGORIES.map((id) => ({ id, label: m.category[id] }))}
            />
          </div>
        </>
      ) : (
        <p className="foot">{kind === "sale" ? m.plainSaleNote : m.boughtNote}</p>
      )}
      <div className="gl">{m.paidWith}</div>
      <Seg
        value={paid}
        onPick={setPaid}
        options={(["cash", "telebirr", "bank"] as const).map((id) => ({ id, label: m.paidWithName[id]! }))}
      />
      <div className="gl">{m.details}</div>
      <div className="g">
        <div className="it">
          <label htmlFor="e-day">{m.date}</label>
          <input
            id="e-day"
            type="date"
            value={day}
            max={addisToday()}
            onChange={(e) => e.target.value && setDay(e.target.value)}
          />
        </div>
      </div>
      <div className="fqs fq-tight">
        <Field label={m.note} optional htmlFor="e-note">
          <input
            id="e-note"
            className="fq-in"
            value={note}
            maxLength={200}
            placeholder={m.noteHint}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        <Field label={m.receiptPhoto} optional htmlFor="e-photo">
          <PhotoBox
            id="e-photo"
            preview={photo?.preview}
            added={photo !== null}
            busy={uploading}
            disabled={uploading || busy}
            onPick={() => file.current?.click()}
          />
        </Field>
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {kind === "expense" && (
        <>
          <div className="g">
            <div className="it">
              <span>{m.repeatMonthly}</span>
              <Switch on={monthly} label={m.repeatMonthly} onChange={setMonthly} />
            </div>
          </div>
          <p className="foot">{m.repeatNote}</p>
        </>
      )}
      <div className="bar col">
        <button className="pill blue" disabled={!ready || busy || uploading} onClick={() => void save()}>
          {busy ? w.loading : w.save}
        </button>
      </div>
    </div>
  );
}

// ── All entries ──────────────────────────────────────────────

interface Repeat {
  id: number;
  category: Category;
  amountSantim: number;
  note: string | null;
  nextDay: string;
}

export function EntriesView({ code, nav }: { code: string; nav: Nav }) {
  const m = tm();
  const w = t();
  const [dates, setDates] = useDates(code);
  const [only, setOnly] = useState<"" | "in" | "out">("");
  const want = `${query(dates)}${only ? `&only=${only}` : ""}`;
  const list = useLoad(
    () => api<{ entries: EntryRow[]; more: boolean }>(`/manage/${code}/entries?${want}`),
    [code, want],
  );
  const reps = useLoad(() => api<{ repeats: Repeat[] }>(`/manage/${code}/repeats`), [code]);
  const [open, setOpen] = useState<EntryRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;

  const back = async (path: string) => {
    setBusy(true);
    setError(null);
    try {
      await api(path, { method: "DELETE" });
      hapticNotify("success");
      list.reload();
      reps.reload();
    } catch (e) {
      hapticNotify("error");
      setError(words(e));
    } finally {
      setBusy(false);
      setOpen(null);
    }
  };
  const days = new Map<string, EntryRow[]>();
  for (const e of list.data?.entries ?? []) days.set(e.day, [...(days.get(e.day) ?? []), e]);
  const title = (e: EntryRow) =>
    e.what === "order"
      ? m.orderNumber(e.id)
      : e.what === "expense"
        ? m.category[e.category!]
        : e.what === "stock"
          ? m.boughtStock
          : e.what === "sale"
            ? m.sale
            : m.soldInShop;

  return (
    <div className="app own">
      <PageTitle text={m.allEntries} />
      <PeriodPicker value={dates} onPick={setDates} />
      <Seg
        value={only}
        onPick={setOnly}
        options={[
          { id: "", label: w.all },
          { id: "in", label: m.moneyIn },
          { id: "out", label: m.moneyOut },
        ]}
      />
      {error && <Notice text={error} error />}
      {!list.data ? (
        <Loading />
      ) : days.size === 0 ? (
        <p className="empty">{m.noEntries}</p>
      ) : (
        [...days].map(([day, rows]) => (
          <div key={day}>
            <div className="gl">{dayShort(day)}</div>
            <div className="g">
              {rows.map((e) => {
                const inn = e.what === "order" || e.what === "sale" || e.what === "shop_sale";
                return (
                  <Row
                    key={`${e.what}${e.id}`}
                    label={title(e)}
                    sub={[e.note, m.paidWithName[e.paidWith], e.everyMonth ? m.everyMonth : null]
                      .filter(Boolean)
                      .join(" · ")}
                    value={inn ? `+ ${amount(e.santim)}` : minus(e.santim)}
                    tone={inn ? "in" : undefined}
                    onClick={() => {
                      haptic();
                      if (e.what === "order") nav.go({ name: "manageOrder", code, number: e.id });
                      else setOpen(e);
                    }}
                  />
                );
              })}
            </div>
          </div>
        ))
      )}
      {list.data?.more && <p className="foot">{m.firstEntries}</p>}
      {(reps.data?.repeats.length ?? 0) > 0 && (
        <>
          <div className="gl">{m.repeatsTitle}</div>
          <div className="g">
            {reps.data!.repeats.map((r) => (
              <div className="it tall" key={r.id}>
                <span>
                  {m.category[r.category]}
                  <small className="sub">
                    {[r.note, m.nextOn(dayOnly(r.nextDay))].filter(Boolean).join(" · ")}
                  </small>
                </span>
                <em>{amount(r.amountSantim)}</em>
                <button
                  className="lnk red-text"
                  disabled={busy}
                  onClick={() => void back(`/manage/${code}/repeats/${r.id}`)}
                >
                  {m.stop}
                </button>
              </div>
            ))}
          </div>
        </>
      )}
      {open && (
        <Ask
          text={`${title(open)} · ${etb(open.santim)}. ${open.what === "shop_sale" ? m.takeBackSale : m.takeBackSure}`}
          yes={m.takeBack}
          no={w.cancel}
          busy={busy}
          also={
            open.hasReceipt
              ? { label: m.seeReceipt, onClick: () => nav.go({ name: "manageReceipt", code, id: open.id }) }
              : open.everyMonth
                ? {
                    label: m.takeBackRepeat,
                    onClick: () => void back(`/manage/${code}/entries/${open.id}?stop=1`),
                  }
                : undefined
          }
          onYes={() =>
            void back(
              open.what === "shop_sale"
                ? `/manage/${code}/sales/${open.id}`
                : `/manage/${code}/entries/${open.id}`,
            )
          }
          onNo={() => setOpen(null)}
        />
      )}
    </div>
  );
}

// ── Messages and who sees the profit ─────────────────────────

export function MoneySettingsView({ code }: { code: string }) {
  const m = tm();
  const page = useLoad(() => api<MoneySettings>(`/manage/${code}/money/settings`), [code]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  if (!page.data) return <Loading />;
  const s = page.data;
  const change = async (patch: Partial<MoneySettings>) => {
    setBusy(true);
    setError(null);
    page.setData({ ...s, ...patch });
    try {
      page.setData(
        await api<MoneySettings>(`/manage/${code}/money/settings`, { method: "PUT", body: patch }),
      );
    } catch (e) {
      page.setData(s);
      hapticNotify("error");
      setError(words(e));
    } finally {
      setBusy(false);
    }
  };
  const row = (key: keyof MoneySettings, label: string, sub?: string) => (
    <div className={`it${sub ? " tall" : ""}`}>
      <span>
        {label}
        {sub && <small className="sub">{sub}</small>}
      </span>
      <Switch on={s[key]} label={label} disabled={busy} onChange={(on) => void change({ [key]: on })} />
    </div>
  );
  return (
    <div className="app own">
      <PageTitle text={m.messagesTitle} />
      {error && <Notice text={error} error />}
      <div className="g" style={{ marginTop: 12 }}>
        {row("eveningSummary", m.eveningSummary, m.eveningSummaryNote)}
        {row("weeklySummary", m.weeklySummary, m.weeklySummaryNote)}
        {row("lowStockAlerts", m.lowStockMessages, m.lowStockMessagesNote)}
      </div>
      <p className="foot">{m.quietNote}</p>
      <div className="gl">{m.whoSees}</div>
      <div className="g">{row("managersSeeProfit", m.managersSee)}</div>
      <p className="foot">{m.managersSeeNote}</p>
    </div>
  );
}

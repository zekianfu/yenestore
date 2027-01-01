import { useState } from "react";
import type { Nav } from "../App";
import { api, apiFile } from "../lib/api";
import { dateLocale, t } from "../lib/i18n";
import { td } from "../lib/i18n-desk";
import { tm } from "../lib/i18n-money";
import { stepTime, useLoad, useRefresh } from "../lib/load";
import { amount } from "../lib/money";
import { changePct, dayOnly, weekday, type EntryRow, type MoneyData, type Period } from "../lib/owner";
import { useRemembered } from "../lib/remember";
import { addisToday } from "../lib/report-dates";
import { bars, type Bar } from "../lib/sheet";
import { Failed, Loading, Notice } from "./common";
import { DeskButton, DeskHead } from "./ComputerViews";

const month = (day: string) =>
  new Date(`${day}T12:00:00+03:00`).toLocaleDateString(dateLocale(), {
    timeZone: "Africa/Addis_Ababa",
    month: "long",
  });
/** "1–7", or "29 Dec – 4 Jan" across two months. */
const span = (b: Bar) =>
  b.from === b.to
    ? String(Number(b.from.slice(8)))
    : b.from.slice(0, 7) === b.to.slice(0, 7)
      ? `${Number(b.from.slice(8))}–${Number(b.to.slice(8))}`
      : `${dayOnly(b.from)} – ${dayOnly(b.to)}`;

/** Money at a desk: the same numbers as on the phone, all on one page. */
export function DeskMoneyView({ code, nav }: { code: string; nav: Nav }) {
  const d = td();
  const m = tm();
  const w = t();
  const today = addisToday();
  // The same choice as the phone's Money and All entries pages.
  const [dates, setDates] = useRemembered<{ period: Period; from: string; to: string }>(
    `manage:${code}:money`,
    { period: "month", from: `${today.slice(0, 8)}01`, to: today },
  );
  const want =
    dates.period === "dates" ? `period=dates&from=${dates.from}&to=${dates.to}` : `period=${dates.period}`;
  const page = useLoad(async () => {
    const [money, days, list] = await Promise.all([
      api<MoneyData>(`/manage/${code}/money?${want}`),
      api<{ days: Array<{ day: string; santim: number }> }>(`/manage/${code}/money/days?${want}`),
      api<{ entries: EntryRow[] }>(`/manage/${code}/entries?${want}`),
    ]);
    return { want, money, days: days.days, entries: list.entries };
  }, [code, want]);
  useRefresh(page.reload, 60_000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const data = page.data;
  if (!data) return <Loading />;
  const { now, prev, range, seesProfit } = data.money;
  const before = dates.period === "dates" ? "" : m.beforeLabel[dates.period];
  const change = seesProfit
    ? changePct(now.profitSantim!, prev?.profitSantim)
    : changePct(now.salesSantim, prev?.salesSantim);
  const says =
    change === null ? null : (
      <>
        <b className={change < 0 ? "down" : "up"}>
          {change < 0 ? "▼" : "▲"} {Math.abs(change)}%
        </b>{" "}
        {d.against(before)}
      </>
    );
  const chart = bars(data.days);
  const top = Math.max(...chart.list.map((b) => b.santim), 1);
  const most = Math.max(...now.byCategory.map((c) => c.santim), 1);
  const title = (e: EntryRow) =>
    e.what === "order"
      ? d.orderDelivered(e.id)
      : e.what === "expense"
        ? m.category[e.category!]
        : e.what === "stock"
          ? m.boughtStock
          : e.what === "sale"
            ? m.sale
            : m.soldInShop;
  /** The time only when it was written down on the day it counts for. */
  const time = (e: EntryRow) => (addisToday(new Date(e.at)) === e.day ? stepTime(e.at) : dayOnly(e.day));
  const name =
    range.from.slice(0, 7) === range.to.slice(0, 7) && dates.period !== "today"
      ? `${m.moneyTab} · ${month(range.from)}`
      : m.moneyTab;

  return (
    <div className="pc-page">
      <DeskHead title={name}>
        {dates.period === "dates" &&
          (["from", "to"] as const).map((side) => (
            <input
              key={side}
              className="pc-b pc-date"
              type="date"
              aria-label={m[side]}
              value={dates[side]}
              max={today}
              onChange={(e) => e.target.value && setDates({ ...dates, [side]: e.target.value })}
            />
          ))}
        <select
          className="pc-b"
          aria-label={m.chooseDates}
          value={dates.period}
          onChange={(e) => setDates({ ...dates, period: e.target.value as Period })}
        >
          <option value="today">{w.today}</option>
          <option value="week">{m.week}</option>
          <option value="month">{w.thisMonth}</option>
          <option value="dates">{m.chooseDates}</option>
        </select>
        {seesProfit && (
          <DeskButton
            label={busy ? d.makingFile : d.excel}
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setError(null);
              apiFile(`/manage/${code}/money/file?${want}`, `${code}-${range.from}-${range.to}.xlsx`)
                .catch((e: unknown) => setError(e instanceof Error ? e.message : w.errSomething))
                .finally(() => setBusy(false));
            }}
          />
        )}
        <DeskButton
          main
          label={`+ ${d.add}`}
          onClick={() => nav.go({ name: "manageEntry", code, kind: "expense" })}
        />
      </DeskHead>
      {(error ?? page.error) && <Notice text={(error ?? page.error)!} error />}
      <div style={data.want === want ? undefined : { opacity: 0.45 }} aria-busy={data.want !== want}>
        <div className="pc-tiles">
          <div>
            <small>{m.salesRow}</small>
            <b>{amount(now.salesSantim)}</b>
            <p>{!seesProfit && says ? says : d.nSold(now.orders + now.shopSales)}</p>
          </div>
          {now.costSantim !== undefined && (
            <div>
              <small>{m.itemsCostYou}</small>
              <b>{amount(now.costSantim)}</b>
              <p>{d.fromCosts}</p>
            </div>
          )}
          <div>
            <small>{m.expensesRow}</small>
            <b>{amount(now.expensesSantim)}</b>
            <p>{d.nKinds(now.byCategory.length)}</p>
          </div>
          {seesProfit && (
            <div>
              <small>{m.profitRow}</small>
              <b>{amount(now.profitSantim!)}</b>
              <p>{says}</p>
            </div>
          )}
        </div>
        {(now.itemsNoCost ?? 0) > 0 && (
          <div className="notice warn">
            {m.noCostNote(now.itemsNoCost!)}{" "}
            <button className="lnk" onClick={() => nav.backTo({ name: "manageProducts", code })}>
              {m.fillCosts}
            </button>
          </div>
        )}
        <div className="pc-two">
          <section className="pc-pan">
            <h2>{d.salesBy[chart.by]}</h2>
            <div className={`pc-bars${chart.list.length > 9 ? " many" : ""}`}>
              {chart.list.map((b) => {
                const label =
                  chart.by === "day"
                    ? `${weekday(b.from)} ${Number(b.from.slice(8))}`
                    : chart.by === "month"
                      ? month(b.from)
                      : span(b);
                return (
                  <div
                    key={b.from}
                    className={b.to === range.to || (b.from <= today && today <= b.to) ? "on" : ""}
                    title={`${label}: ${amount(b.santim)}`}
                  >
                    <u>{b.santim ? amount(Math.round(b.santim / 100) * 100) : ""}</u>
                    <i style={{ height: `${Math.max(Math.round((b.santim / top) * 150), 2)}px` }} />
                    <span>{label}</span>
                  </div>
                );
              })}
            </div>
          </section>
          <section className="pc-pan">
            <h2>{d.expensesEtb}</h2>
            {now.byCategory.length === 0 && <p className="dim">{d.noExpenses}</p>}
            {now.byCategory.map((c) => (
              <div className="pc-kind" key={c.category}>
                <span>
                  {m.category[c.category]}
                  <i>
                    <i style={{ width: `${Math.max(Math.round((c.santim / most) * 100), 1)}%` }} />
                  </i>
                </span>
                <b>{amount(c.santim)}</b>
              </div>
            ))}
          </section>
        </div>
        <section className="pc-pan">
          <h2>
            {d.latest}
            <button className="lnk" onClick={() => nav.go({ name: "manageEntries", code })}>
              {d.seeAll}
            </button>
          </h2>
          {data.entries.length === 0 ? (
            <p className="dim">{m.noEntries}</p>
          ) : (
            <table className="pc-table">
              <thead>
                <tr>
                  <th>{d.when}</th>
                  <th>{d.what}</th>
                  <th>{m.paidWith}</th>
                  <th>{d.by}</th>
                  <th className="r">{d.etb}</th>
                </tr>
              </thead>
              <tbody>
                {data.entries.slice(0, 12).map((e) => {
                  const inn = e.what === "order" || e.what === "sale" || e.what === "shop_sale";
                  return (
                    <tr key={`${e.what}${e.id}`}>
                      <td>{time(e)}</td>
                      <td>
                        {title(e)}
                        {e.note ? `: ${e.note}` : ""}
                      </td>
                      <td>{m.paidWithName[e.paidWith] ?? ""}</td>
                      <td>{e.by ?? "Yene Store"}</td>
                      <td className={`r${inn ? " in" : ""}`}>
                        {inn ? "+" : "−"} {amount(e.santim)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}

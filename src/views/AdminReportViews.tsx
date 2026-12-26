import { useState } from "react";
import type { Nav } from "../App";
import { api, type Me, type Report, type ReportPeriod } from "../lib/api";
import { t } from "../lib/i18n";
import { useLoad } from "../lib/load";
import { amount, etb } from "../lib/money";
import { dayLabel, presetOf, presetRange, type DateRange, type Preset } from "../lib/report-dates";
import { askToMessage, haptic, hapticNotify } from "../lib/telegram";
import { Chev, Failed, Loading, Notice, PageTitle } from "./common";

/**
 * Super admin, step 3d-3: reports for any dates, and the same report as an Excel file the bot
 * sends to your own chat. Orders count on the day they were placed, sales on the day they were
 * delivered (as on the dashboard).
 */

const PRESETS: Preset[] = ["today", "week", "month", "lastMonth"];

/** Sales per day or month as bars. Tapping a bar shows that day's numbers. */
function SalesChart({
  periods,
  unit,
  range,
}: {
  periods: ReportPeriod[];
  unit: Report["unit"];
  range: DateRange;
}) {
  const w = t();
  const [picked, setPicked] = useState<number | null>(null);
  const max = Math.max(...periods.map((p) => p.salesSantim), 0);
  const sel = picked !== null ? periods[picked] : undefined;
  const totalOrders = periods.reduce((n, p) => n + p.placed, 0);
  const totalSales = periods.reduce((n, p) => n + p.salesSantim, 0);
  return (
    <div className="chart">
      <div className="chart-head">
        <b>
          {sel ? dayLabel(sel.day, unit) : max ? w.chartTotal(totalOrders, amount(totalSales)) : w.noSalesYet}
        </b>
        <small>{sel ? w.chartTotal(sel.placed, amount(sel.salesSantim)) : max ? w.chartTap : ""}</small>
      </div>
      <div className="bars">
        {periods.map((p, i) => (
          <button
            key={p.day}
            className={`${picked === null || picked === i ? "on" : ""}${p.salesSantim ? "" : " zero"}`}
            aria-pressed={picked === i}
            aria-label={`${dayLabel(p.day, unit)}: ${etb(p.salesSantim)}`}
            onClick={() => {
              haptic("light");
              setPicked(picked === i ? null : i);
            }}
          >
            <i
              style={{
                height: max ? `${Math.max((p.salesSantim / max) * 100, p.salesSantim ? 4 : 1.5)}%` : "1.5%",
              }}
            />
          </button>
        ))}
      </div>
      {range.from !== range.to && (
        <div className="chart-foot">
          <span>{dayLabel(range.from)}</span>
          <span>{dayLabel(range.to)}</span>
        </div>
      )}
    </div>
  );
}

export function AdminReportsView({ me, setMe, nav }: { me: Me; setMe: (m: Me) => void; nav: Nav }) {
  const w = t();
  const [range, setRange] = useState<DateRange>(() => presetRange("month"));
  const preset = presetOf(range);
  const r = useLoad(
    // A year of numbers can take longer than a normal page.
    () => api<Report>(`/admin/reports?from=${range.from}&to=${range.to}`, { timeoutMs: 45_000 }),
    [range.from, range.to],
  );
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);

  const pick = (next: DateRange) => {
    setNote(null);
    setRange(next);
  };

  const sendExcel = async () => {
    setSending(true);
    setNote(null);
    try {
      // The bot can only send the file once you allow it to message you.
      if (!me.canMessage) {
        if (!(await askToMessage())) {
          hapticNotify("error");
          setNote({ text: w.excelNeedsMessages, error: true });
          return;
        }
        setMe({ ...me, canMessage: true });
      }
      await api("/admin/reports/excel", { body: range });
      hapticNotify("success");
      setNote({ text: w.excelSent });
    } catch (e) {
      hapticNotify("error");
      setNote({ text: (e as Error).message, error: true });
    } finally {
      setSending(false);
    }
  };

  const x = r.data;
  // While new dates load, the old numbers stay on screen; a wrong range shows its error.
  if (r.error && !x) return <Failed text={r.error} retry={r.reload} />;
  if (!x) return <Loading />;
  const s = x.summary;
  // The numbers on screen are for other dates while new ones load, or when the new dates failed.
  const stale = x.range.from !== range.from || x.range.to !== range.to;

  return (
    <div className="app wide reports">
      <PageTitle text={w.reports} />
      <div className="seg sm">
        {PRESETS.map((p) => (
          <button
            key={p}
            className={preset === p ? "s" : ""}
            aria-pressed={preset === p}
            onClick={() => {
              haptic("light");
              pick(presetRange(p));
            }}
          >
            {w.presetShort[p]}
          </button>
        ))}
      </div>
      <div className="g nt">
        <label className="it">
          <span>{w.fromDay}</span>
          <input
            type="date"
            value={range.from}
            min="2024-01-01"
            max={range.to}
            onChange={(e) => e.target.value && pick({ ...range, from: e.target.value })}
          />
        </label>
        <label className="it">
          <span>{w.toDay}</span>
          <input
            type="date"
            value={range.to}
            min={range.from}
            onChange={(e) => e.target.value && pick({ ...range, to: e.target.value })}
          />
        </label>
      </div>
      {r.error && stale && <Notice text={r.error} error />}

      <div
        className="cols"
        // Hidden by style, not the hidden attribute: the computer layout sets display: grid.
        style={r.error && stale ? { display: "none" } : stale ? { opacity: 0.4 } : undefined}
        aria-busy={stale}
      >
        <div>
          <div className="stats">
            <div>
              <b>{s.placed}</b>
              <small>{w.placedWord}</small>
            </div>
            <div>
              <b>{s.delivered}</b>
              <small>{w.deliveredWord}</small>
            </div>
            <div>
              <b>{amount(s.salesSantim)}</b>
              <small>{w.sales}</small>
            </div>
          </div>
          <div className="stats">
            <div>
              <b>{s.cancelled}</b>
              <small>{w.cancelledWord}</small>
            </div>
            <div>
              <b>{amount(s.averageSantim)}</b>
              <small>{w.avgOrder}</small>
            </div>
            <div>
              <b>{s.buyers}</b>
              <small>{w.buyersWord}</small>
            </div>
          </div>
          <div className="gl">{x.unit === "day" ? w.salesByDay : w.salesByMonth}</div>
          <SalesChart
            key={`${x.range.from}:${x.range.to}`}
            periods={x.periods}
            unit={x.unit}
            range={x.range}
          />

          <div className="gl">{w.moreNumbers}</div>
          <div className="g nt">
            <div className="it kv">
              <span>{w.itemsSold}</span>
              <em>{s.itemsSold}</em>
            </div>
            <div className="it kv">
              <span>{w.deliveryFees}</span>
              <em>{etb(s.deliveryFeesSantim)}</em>
            </div>
            <div className="it kv">
              <span>{w.newBuyersWord}</span>
              <em>{s.newBuyers}</em>
            </div>
            <div className="it kv">
              <span>{w.shopsOpenedWord}</span>
              <em>{s.shopsOpened}</em>
            </div>
            <div className="it kv tall">
              <span>{w.requestsWord}</span>
              <em>{w.requestsLine(s.requests.received, s.requests.approved, s.requests.declined)}</em>
            </div>
          </div>
        </div>

        <div>
          <div className="gl">{w.topShops(x.shops.rows.length, x.shops.count)}</div>
          <div className="g nt">
            {x.shops.rows.length === 0 && (
              <div className="it">
                <span style={{ color: "var(--grey)" }}>{w.noOrdersInDates}</span>
              </div>
            )}
            {x.shops.rows.map((shop) => (
              <button
                key={shop.id}
                className="it tall"
                onClick={() => nav.go({ name: "adminShop", id: shop.id })}
              >
                <span>
                  {shop.name}
                  <span className="sub">{w.shopLine(shop.placed, shop.delivered)}</span>
                </span>
                <em>{amount(shop.salesSantim)}</em>
                <Chev />
              </button>
            ))}
          </div>

          {x.cities.length > 0 && (
            <>
              <div className="gl">{w.cities}</div>
              <div className="g nt">
                {x.cities.map((c) => (
                  <div key={c.city ?? ""} className="it tall">
                    <span>
                      {c.city ?? w.noCity}
                      <span className="sub">{w.cityLine(c.shops, c.placed)}</span>
                    </span>
                    <em>{amount(c.salesSantim)}</em>
                  </div>
                ))}
              </div>
            </>
          )}

          {x.bestSellers.length > 0 && (
            <>
              <div className="gl">{w.bestSellers}</div>
              <div className="g nt">
                {x.bestSellers.map((b) => (
                  <div key={`${b.shopId}:${b.product}`} className="it tall">
                    <span>
                      {b.product}
                      <span className="sub">{w.soldLine(b.shopName, b.qty)}</span>
                    </span>
                    <em>{amount(b.salesSantim)}</em>
                  </div>
                ))}
              </div>
            </>
          )}

          {x.cancellations.length > 0 && (
            <>
              <div className="gl">{w.cancelledByReason}</div>
              <div className="g nt">
                {x.cancellations.map((c) => (
                  <div key={c.reason} className="it kv">
                    <span>{w.reasonWord[c.reason] ?? c.reason}</span>
                    <em>{c.orders}</em>
                  </div>
                ))}
              </div>
            </>
          )}
          <p className="foot">{w.countRule}</p>
        </div>
      </div>

      <div className="bar col">
        {note && <Notice text={note.text} error={note.error} />}
        <button className="pill blue" disabled={sending || stale} onClick={() => void sendExcel()}>
          {w.sendExcel}
        </button>
        <p>{w.excelNote}</p>
      </div>
    </div>
  );
}

/**
 * Item alerts (design-renders-2026-12-25/alerts.png, approved 25 Dec): a buyer's saved searches.
 *   I1  the "Tell me when new ones come in" row under a search (in MarketViews)
 *   I2  New alert / Edit alert
 *   I3  Alerts (from the ☰ menu)
 *   I4  one alert with its matches
 * The bot's messages (I5) are written by the server.
 */
import { kindName, useKinds } from "../lib/kinds";
import { useState } from "react";
import type { Nav } from "../App";
import type { AlertFind } from "../lib/find";
import { Icon, ProductArt } from "../components/Icon";
import { RowPrice } from "../components/Price";
import { api, type AlertDetail, type ItemAlert, type Me } from "../lib/api";
import { dateLocale, t } from "../lib/i18n";
import { useLoad } from "../lib/load";
import { amount, etb } from "../lib/money";
import { askToMessage, haptic, hapticNotify } from "../lib/telegram";
import { Chev, Failed, Fab, Loading, Notice, PageTitle } from "./common";
import { ShopLine } from "./MarketViews";
import { allowLeave, useLeaveGuard } from "../lib/leave-guard";

const DAY = 86_400_000;

const daysLeft = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / DAY));
const dayMonth = (iso: string) =>
  new Date(iso).toLocaleDateString(dateLocale(), {
    timeZone: "Africa/Addis_Ababa",
    day: "numeric",
    month: "short",
  });
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

function Bell({ grey }: { grey?: boolean }) {
  return (
    <div className="tile" style={{ background: grey ? "#8e8e93" : "#ff9500" }}>
      <Icon name="bell" size={17} />
    </div>
  );
}

/** I3: the buyer's alerts, active first, then ended ones that can be started again. */
export function AlertsView({ nav }: { nav: Nav }) {
  return (
    <div className="app">
      <PageTitle text={t().alertsTitle} />
      <AlertsList nav={nav} />
    </div>
  );
}

/** The list itself: on its own page, and under "Searches" on the Saved page. */
export function AlertsList({ nav, aboveTabs = false }: { nav: Nav; aboveTabs?: boolean }) {
  const kinds = useKinds();
  const w = t();
  const list = useLoad(() => api<{ on: boolean; limit: number; alerts: ItemAlert[] }>("/alerts"), []);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  const renew = async (id: number) => {
    haptic();
    setBusy(id);
    setError("");
    try {
      await api(`/alerts/${id}/renew`, { method: "POST" });
      hapticNotify("success");
      list.reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };
  const d = list.data;
  const active = d?.alerts.filter((a) => !a.ended) ?? [];
  const ended = d?.alerts.filter((a) => a.ended) ?? [];
  return (
    <>
      {list.error ? (
        <Failed text={list.error} retry={list.reload} />
      ) : !d ? (
        <Loading />
      ) : (
        <>
          {!d.on && <Notice text={w.alertsOff} />}
          {error && <Notice text={error} error />}
          {d.alerts.length === 0 ? (
            <p className="empty">{w.noAlertsYet}</p>
          ) : (
            <>
              {active.length > 0 && (
                <>
                  <div className="gl">{w.activeCount(active.length, d.limit)}</div>
                  <div className="g">
                    {active.map((a) => {
                      const left = daysLeft(a.expiresAt);
                      // As drawn: the top price beside the words; new matches, or else type and
                      // area, or else "Nothing yet", then the days left on the second line.
                      const typeArea = [a.shopType ? kindName(a.shopType, kinds) : null, a.area].filter(
                        Boolean,
                      );
                      const sub = [
                        ...(a.newCount > 0
                          ? [w.alertNewCount(a.newCount)]
                          : typeArea.length
                            ? typeArea
                            : [w.nothingYet]),
                        w.daysLeft(left),
                      ];
                      const title =
                        a.maxPrice !== null ? `${a.label} · ${w.alertUnder(etb(a.maxPrice * 100))}` : a.label;
                      return (
                        <div className="it tall" key={a.id}>
                          <button
                            className="row-main"
                            onClick={() => {
                              haptic();
                              nav.go({ name: "alert", id: a.id });
                            }}
                          >
                            <Bell />
                            <span>
                              {title}
                              <small className="sub">{sub.join(" · ")}</small>
                            </span>
                          </button>
                          {left <= 3 && d.on ? (
                            <button
                              className="row-act"
                              disabled={busy === a.id}
                              onClick={() => void renew(a.id)}
                            >
                              {w.keepWord}
                            </button>
                          ) : (
                            <>
                              {a.newCount > 0 && <b className="badge inl">{a.newCount}</b>}
                              <Chev />
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
              {ended.length > 0 && (
                <>
                  <div className="gl">{w.endedWord}</div>
                  <div className="g">
                    {ended.map((a) => (
                      <div className="it tall" key={a.id}>
                        <button
                          className="row-main"
                          onClick={() => {
                            haptic();
                            nav.go({ name: "alert", id: a.id });
                          }}
                        >
                          <Bell grey />
                          <span>
                            {a.label}
                            <small className="sub">{w.endedOn(dayMonth(a.expiresAt))}</small>
                          </span>
                        </button>
                        {d.on && (
                          <button
                            className="row-act"
                            disabled={busy === a.id}
                            onClick={() => void renew(a.id)}
                          >
                            {w.againWord}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </>
      )}
      {d?.on && active.length < d.limit && (
        <Fab label={w.newAlert} aboveTabs={aboveTabs} onClick={() => nav.go({ name: "alertEdit" })} />
      )}
    </>
  );
}

/** I4: one alert, its limits, and what matches it now, newest first with why it came. */
export function AlertView({ id, nav }: { id: number; nav: Nav }) {
  const kinds = useKinds();
  const w = t();
  const one = useLoad(() => api<AlertDetail>(`/alerts/${id}`), [id]);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  if (one.error) return <Failed text={one.error} retry={one.reload} />;
  const d = one.data;
  if (!d) return <Loading />;
  const a = d.alert;
  const remove = async () => {
    setError("");
    try {
      await api(`/alerts/${id}`, { method: "DELETE" });
      hapticNotify("success");
      nav.back();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const when = (iso: string | null) => {
    if (!iso) return "";
    const today = dayMonth(new Date().toISOString());
    return dayMonth(iso) === today ? w.today.toLowerCase() : dayMonth(iso);
  };
  return (
    <div className="app">
      <PageTitle
        text={a.label}
        right={
          <button
            className="bar-btn text"
            onClick={() => {
              haptic();
              nav.go({ name: "alertEdit", id: a.id });
            }}
          >
            {w.editWord}
          </button>
        }
      />
      {error && <Notice text={error} error />}
      <div className="g" style={{ marginTop: 8 }}>
        <div className="it">
          <span>{w.topPrice}</span>
          <em>{a.maxPrice !== null ? etb(a.maxPrice * 100) : w.noTopPrice}</em>
        </div>
        <div className="it">
          <span>{w.typeArea}</span>
          <em>
            {a.shopType ? kindName(a.shopType, kinds) : w.anyType} · {a.area ?? w.anywhere}
          </em>
        </div>
        <div className="it">
          <span>{w.alertEnds}</span>
          <em>
            {a.ended
              ? w.endedOn(dayMonth(a.expiresAt))
              : `${dayMonth(a.expiresAt)} · ${w.daysLeft(daysLeft(a.expiresAt))}`}
          </em>
        </div>
      </div>
      <div className="gl">{w.matchesWord}</div>
      {d.items.length === 0 ? (
        <p className="empty">{w.noMatchesYet}</p>
      ) : (
        <div className="g">
          {d.items.map((p) => (
            <button
              key={`${p.shop.code}/${p.publicId}`}
              className="ci"
              onClick={() => nav.go({ name: "product", code: p.shop.code, id: p.publicId, from: "market" })}
            >
              <div className="ph">
                <ProductArt src={p.photo} type={p.shop.type} size={34} />
              </div>
              <div className="m">
                <div className="n">{p.name}</div>
                {p.reason === "new" && <span className="lbl2 ok">{w.reasonNew(when(p.matchedAt))}</span>}
                {p.reason === "restock" && (
                  <span className="lbl2 ac">{w.reasonRestock(when(p.matchedAt))}</span>
                )}
                {p.reason === "cheaper" && p.wasPrice !== null && (
                  <span className="lbl2 wa">
                    {w.reasonCheaper(etb(p.matchPrice ?? p.priceFrom), amount(p.wasPrice * 100))}
                  </span>
                )}
                {!p.reason && p.meta && <div className="v">{p.meta}</div>}
                {!p.inStock && <span className="lbl2 no">{w.soldOut}</span>}
                <ShopLine shop={p.shop} />
              </div>
              <RowPrice p={p} />
            </button>
          ))}
        </div>
      )}
      {asking ? (
        <div className="g nt">
          <div className="it">
            <span>{w.deleteAlertConfirm}</span>
          </div>
          <button
            className="it"
            onClick={() => {
              setAsking(false);
              void remove();
            }}
          >
            <span style={{ color: "var(--red)", fontWeight: 600 }}>{w.deleteAlert}</span>
          </button>
          <button className="it" onClick={() => setAsking(false)}>
            <span>{w.notYet}</span>
          </button>
        </div>
      ) : (
        <div className="g nt">
          <button className="it" onClick={() => setAsking(true)}>
            <span style={{ color: "var(--red)" }}>{w.deleteAlert}</span>
          </button>
        </div>
      )}
    </div>
  );
}

/** I2: a new alert (words from the search) or changes to one. Top price, type and area are optional. */
export function AlertEditView({
  id,
  label: startLabel,
  price: startPrice,
  find,
  me,
  nav,
}: {
  id?: number;
  label?: string;
  /** Whole ETB. */
  price?: number | null;
  /** The search it is saved from, with its filters. */
  find?: AlertFind;
  me: Me;
  nav: Nav;
}) {
  const kinds = useKinds();
  const w = t();
  const blank = {
    label: startLabel ?? "",
    price: startPrice ? String(startPrice) : "",
    type: null,
    area: null,
  };
  const existing = useLoad(() => (id ? api<AlertDetail>(`/alerts/${id}`) : Promise.resolve(null)), [id]);
  const areas = useLoad(() => api<{ areas: string[] }>("/alerts/areas"), []);
  const [form, setForm] = useState<{
    label: string;
    price: string;
    type: string | null;
    area: string | null;
  } | null>(id ? null : blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // What the form opened with, so Back asks first only when something was changed.
  const was = existing.data?.alert;
  const opened = id
    ? was
      ? {
          label: was.label,
          price: was.maxPrice !== null ? String(was.maxPrice) : "",
          type: was.shopType,
          area: was.area,
        }
      : null
    : blank;
  useLeaveGuard(!busy && form !== null && opened !== null && JSON.stringify(form) !== JSON.stringify(opened));
  if (existing.error) return <Failed text={existing.error} retry={existing.reload} />;
  if (id && !form && existing.data) {
    const a = existing.data.alert;
    setForm({
      label: a.label,
      price: a.maxPrice !== null ? String(a.maxPrice) : "",
      type: a.shopType,
      area: a.area,
    });
  }
  if (!form) return <Loading />;
  const price = form.price.replace(/[,\s]/g, "");
  // The server takes whole ETB up to 100,000,000.
  const priceOk = price === "" || (/^[1-9]\d{0,8}$/.test(price) && Number(price) <= 100_000_000);
  const ready = form.label.trim().length >= 2 && priceOk;

  const save = async () => {
    haptic();
    setBusy(true);
    setError("");
    try {
      // The bot can only message someone who allowed it; Telegram asks once, here.
      if (!me.canMessage) await askToMessage();
      const body = {
        label: form.label.trim(),
        maxPrice: price === "" ? null : Number(price),
        shopType: form.type,
        area: form.area,
      };
      const r = id
        ? await api<{ id: number }>(`/alerts/${id}`, { method: "PUT", body })
        : await api<{ id: number }>("/alerts", {
            body: {
              ...body,
              // Words changed here are looked for as they are, without the search's filters.
              find:
                find && body.label === (startLabel ?? "").trim()
                  ? find
                  : { q: body.label, f: "", minPrice: null, sale: false },
            },
          });
      hapticNotify("success");
      allowLeave();
      if (id) nav.back();
      else nav.replace({ name: "alert", id: r.id });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      <PageTitle text={id ? w.editAlert : w.newAlert} />
      <div className="gl" style={{ paddingTop: 8 }}>
        {w.lookingFor}
      </div>
      <div className="g">
        <div className="it">
          <label>{w.wordsLabel}</label>
          <input
            className="inl"
            value={form.label}
            maxLength={60}
            enterKeyHint="next"
            onChange={(e) => setForm({ ...form, label: e.target.value })}
          />
        </div>
        <div className="it">
          <label>{w.topPrice}</label>
          <input
            className="inl"
            value={form.price}
            inputMode="numeric"
            placeholder={w.optional}
            maxLength={12}
            onChange={(e) => setForm({ ...form, price: e.target.value.replace(/[^\d,]/g, "") })}
          />
        </div>
      </div>
      <div className="gl">{w.typeLabel}</div>
      <div className="chips">
        {[null, ...(kinds ?? []).map((k) => k.key)].map((type) => (
          <button
            key={type ?? "any"}
            className={`chip${form.type === type ? " s" : ""}`}
            onClick={() => {
              haptic();
              setForm({ ...form, type });
            }}
          >
            {type ? kindName(type, kinds) : w.anyType}
          </button>
        ))}
      </div>
      <div className="g nt">
        <div className="it">
          <label>{w.areaLabel}</label>
          <select
            value={form.area ?? ""}
            onChange={(e) => setForm({ ...form, area: e.target.value || null })}
            aria-label={w.areaLabel}
          >
            <option value="">{w.anywhere}</option>
            {form.area && !(areas.data?.areas ?? []).includes(form.area) && (
              <option value={form.area}>{form.area}</option>
            )}
            {(areas.data?.areas ?? []).map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="gl">{w.youGetMessageWhen}</div>
      <div className="g nt">
        {[w.whenListed, w.whenRestock, w.whenCheaper].map((x) => (
          <div className="it" key={x}>
            <span>{x}</span>
            <span className="chk">✓</span>
          </div>
        ))}
      </div>
      <p className="note" style={{ marginTop: -8 }}>
        {w.alertRules}
      </p>
      {!priceOk && <Notice text={w.priceWholeEtb} error />}
      {error && <Notice text={error} error />}
      <div className="bar col">
        <button className="pill blue" disabled={!ready || busy} onClick={() => void save()}>
          {busy ? w.loading : id ? w.save : w.saveAlert}
        </button>
        {!busy && form.label.trim().length < 2 && <p>{w.needAlertWords}</p>}
      </div>
    </div>
  );
}

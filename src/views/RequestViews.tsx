import { useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { localPhone, shortWhen } from "../lib/admin";
import { api, type Me, type Product, type Shop, type ShopPage } from "../lib/api";
import { sharePhone } from "../lib/phone";
import { t } from "../lib/i18n";
import type { ShopKind } from "../lib/kinds";
import { useLoad } from "../lib/load";
import { etb } from "../lib/money";
import { haptic } from "../lib/telegram";
import { priceWithUnit, type RequestRow, requestDates } from "../lib/requests";
import { Failed, ItemThumb, Loading, Notice, PageTitle, Toast } from "./common";

/**
 * "Ask the seller" (kinds.png K2–K5): cars, rentals and houses are asked about instead of put in
 * a cart. The buyer sends a request; the shop sees it under Requests and calls back.
 */

/** Today in Addis Ababa as YYYY-MM-DD, plus `plus` days. */
function addisDay(plus = 0): string {
  return new Date(Date.now() + 3 * 3_600_000 + plus * 86_400_000).toISOString().slice(0, 10);
}
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000) + 1;

/** The bottom bar of an "ask the seller" item: Call the seller, and Ask about it / Book a visit. */
export function AskBar({ shop, kind, onAsk }: { shop: Shop; kind: ShopKind; onAsk: () => void }) {
  const w = t();
  const closed = shop.status !== "open";
  return (
    <div className="bar">
      {shop.phone && (
        <a className="pill grey ic" href={`tel:${shop.phone}`} onClick={() => haptic()}>
          <Icon name="phone" size={18} /> {w.callSeller}
        </a>
      )}
      <button
        className="pill blue"
        disabled={closed}
        onClick={() => {
          haptic("medium");
          onAsk();
        }}
      >
        {kind.dates === "day" ? w.bookVisit : w.askAboutIt}
      </button>
    </div>
  );
}

/** K3: the request form, with the dates the kind asks for and the buyer's phone. */
export function RequestFormView({
  code,
  id,
  page,
  loadShop,
  nav,
  me,
  setMe,
}: {
  code: string;
  id: string;
  page: ShopPage | undefined;
  loadShop: (code: string) => Promise<ShopPage>;
  nav: Nav;
  me: Me;
  setMe: (m: Me) => void;
}) {
  const w = t();
  const shopData = useLoad(() => (page ? Promise.resolve(page) : loadShop(code)), [code]);
  const product = useLoad(() => api<Product>(`/shops/${code}/products/${id}`), [code, id]);
  const [from, setFrom] = useState(() => addisDay(1));
  const [to, setTo] = useState(() => addisDay(3));
  const [visit, setVisit] = useState(() => addisDay(1));
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phoneWait, setPhoneWait] = useState(false);
  const [toast, setToast] = useState("");

  const shop = (page ?? shopData.data)?.shop;
  const p = product.data;
  if (product.error) return <Failed text={product.error} retry={product.reload} />;
  if (!shop && shopData.error) return <Failed text={shopData.error} retry={shopData.reload} />;
  if (!p || !shop?.kind) return <Loading />;
  const kind = shop.kind;
  const price = Math.min(...p.variants.map((v) => v.priceSantim));
  const days = kind.dates === "range" && from && to && to >= from ? daysBetween(from, to) : null;
  const total = p.priceUnit === "day" && days ? price * days : null;

  const askPhone = async () => {
    haptic();
    setPhoneWait(true);
    try {
      const r = await sharePhone(me);
      if (r && "me" in r) setMe(r.me);
      else if (r) setError(r.error);
    } finally {
      setPhoneWait(false);
    }
  };

  const send = async () => {
    if (busy || !me.phone) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/shops/${code}/products/${id}/request`, {
        body: {
          message: message.trim() || null,
          from: kind.dates === "range" ? from : null,
          to: kind.dates === "range" ? to : null,
          visit: kind.dates === "day" ? visit : null,
        },
      });
      haptic("medium");
      setToast(w.requestSent);
      setTimeout(() => nav.replace({ name: "requests", code }), 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : w.tryAgain);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app">
      <PageTitle text={kind.dates === "day" ? w.bookVisit : w.askAboutIt} />
      {error && <Notice text={error} error />}
      <div className="g">
        <div className="it">
          <div className="tile" style={{ background: kind.colour }}>
            <Icon name={kind.icon} size={18} />
          </div>
          <span className="tx">
            <span>{p.name}</span>
            <small>{priceWithUnit(price, p.priceUnit)}</small>
          </span>
        </div>
      </div>

      {kind.dates === "range" && (
        <div className="g nt">
          <label className="it kv">
            <span>{w.dateFrom}</span>
            <input
              type="date"
              value={from}
              min={addisDay(0)}
              max={addisDay(365)}
              onChange={(e) => {
                setFrom(e.target.value);
                if (to < e.target.value) setTo(e.target.value);
              }}
            />
          </label>
          <label className="it kv">
            <span>{w.dateTo}</span>
            <input type="date" value={to} min={from || addisDay(0)} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
      )}
      {kind.dates === "day" && (
        <div className="g nt">
          <label className="it kv">
            <span>{w.visitOn}</span>
            <input
              type="date"
              value={visit}
              min={addisDay(0)}
              max={addisDay(60)}
              onChange={(e) => setVisit(e.target.value)}
            />
          </label>
        </div>
      )}

      <div className="gl">{w.yourMessage}</div>
      <div className="g">
        <label className="it">
          <textarea
            rows={3}
            maxLength={500}
            value={message}
            placeholder={w.requestMessageHint}
            onChange={(e) => setMessage(e.target.value)}
          />
        </label>
      </div>

      <div className="g nt">
        {days !== null && (
          <div className="it kv">
            <span>{w.nDays(days)}</span>
            <em>{total ? etb(total) : ""}</em>
          </div>
        )}
        <div className="it kv">
          <span>{w.yourPhone}</span>
          {me.phone ? (
            <em>{localPhone(me.phone)}</em>
          ) : (
            <button
              style={{ color: "var(--a-ink, var(--a))", fontWeight: 600, fontSize: 16 }}
              disabled={phoneWait}
              onClick={() => void askPhone()}
            >
              {phoneWait ? w.phoneWaiting : w.sharePhone}
            </button>
          )}
        </div>
      </div>
      <p className="gl">{w.requestNotBooking}</p>

      <div className="bar">
        <button
          className="pill blue"
          disabled={busy || !me.phone || shop.status !== "open"}
          onClick={() => void send()}
        >
          {w.sendRequest}
        </button>
      </div>
      {toast && <Toast text={toast} onDone={() => setToast("")} />}
    </div>
  );
}

/** The buyer's own requests at this shop (the Requests tab of an "ask the seller" shop). */
export function MyRequestsView({ code, type, nav }: { code: string; type?: string; nav: Nav }) {
  const w = t();
  const list = useLoad(() => api<{ requests: RequestRow[] }>(`/shops/${code}/requests`), [code]);
  if (list.error) return <Failed text={list.error} retry={list.reload} />;
  if (!list.data) return <Loading />;
  const rows = list.data.requests;
  return (
    <div className="app">
      <PageTitle text={w.myRequests} />
      {rows.length === 0 ? (
        <p className="lead" style={{ textAlign: "center" }}>
          {w.noMyRequests}
        </p>
      ) : (
        <div className="g">
          {rows.map((r) => (
            <button
              key={r.id}
              className="it"
              onClick={() => nav.go({ name: "product", code, id: r.productId })}
            >
              <ItemThumb src={r.photo} type={type} />
              <span className="tx">
                <span>{r.productName}</span>
                <small>{[requestDates(r), shortWhen(r.createdAt)].filter(Boolean).join(" · ")}</small>
              </span>
              <span className={`cap2 ${r.status === "new" ? "ac" : "ok"}`}>
                {r.status === "new" ? w.requestWaiting : w.requestHandled}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** K5: the shop's requests, New or Handled, with Call and Mark handled. */
export function ShopRequestsView({ code }: { code: string }) {
  const w = t();
  const [status, setStatus] = useState<"new" | "handled">("new");
  const [more, setMore] = useState<RequestRow[]>([]);
  const [cursor, setCursor] = useState<number | null | undefined>(undefined);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const list = useLoad(
    () =>
      api<{ requests: RequestRow[]; waiting: number; more: number | null }>(
        `/manage/${code}/requests?status=${status}`,
      ),
    [code, status],
  );
  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;
  const data = list.data;
  const next = cursor === undefined ? (data?.more ?? null) : cursor;
  const rows = [...(data?.requests ?? []), ...more];

  const pick = (s: "new" | "handled") => {
    if (s === status) return;
    haptic();
    setMore([]);
    setCursor(undefined);
    setStatus(s);
  };
  const handled = async (id: number) => {
    setBusyId(id);
    setError(null);
    try {
      await api(`/manage/${code}/requests/${id}/handled`, { method: "POST" });
      haptic("medium");
      setMore([]);
      setCursor(undefined);
      list.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : w.tryAgain);
    } finally {
      setBusyId(null);
    }
  };
  const showMore = async () => {
    if (!next) return;
    try {
      const page = await api<{ requests: RequestRow[]; more: number | null }>(
        `/manage/${code}/requests?status=${status}&before=${next}`,
      );
      setMore((m) => [...m, ...page.requests]);
      setCursor(page.more);
    } catch (err) {
      setError(err instanceof Error ? err.message : w.tryAgain);
    }
  };

  return (
    <div className="app">
      <PageTitle text={w.requestsTab} />
      <div className="seg">
        <button className={status === "new" ? "s" : ""} onClick={() => pick("new")}>
          {w.requestsNew}
          {data && data.waiting > 0 ? ` ${data.waiting}` : ""}
        </button>
        <button className={status === "handled" ? "s" : ""} onClick={() => pick("handled")}>
          {w.requestsHandled}
        </button>
      </div>
      {error && <Notice text={error} error />}
      {!data ? (
        <Loading />
      ) : rows.length === 0 ? (
        <p className="lead" style={{ textAlign: "center" }}>
          {status === "new" ? w.noBuyerRequests : w.noHandledRequests}
        </p>
      ) : (
        rows.map((r) => {
          const dates = requestDates(r);
          return (
            <div className="g rq" key={r.id}>
              <div className="it kv">
                <span>
                  <b>{r.buyer?.name ?? w.deletedBuyer}</b>
                </span>
                <em>{shortWhen(r.createdAt)}</em>
              </div>
              <div className="it">
                <span className="tx">
                  <span>
                    {r.productName}
                    {r.message ? ` · “${r.message}”` : ""}
                  </span>
                  {dates && <small>{dates}</small>}
                </span>
              </div>
              <div className="it two2">
                {r.buyer?.phone && (
                  <a className="pill grey ic" href={`tel:${r.buyer.phone}`} onClick={() => haptic()}>
                    <Icon name="phone" size={17} /> {w.call}
                  </a>
                )}
                {r.status === "new" && (
                  <button className="pill blue" disabled={busyId === r.id} onClick={() => void handled(r.id)}>
                    {w.markHandled}
                  </button>
                )}
              </div>
            </div>
          );
        })
      )}
      {next && (
        <div className="g">
          <button className="it" onClick={() => void showMore()}>
            <span style={{ color: "var(--a-ink, var(--a))" }}>{w.showMore}</span>
          </button>
        </div>
      )}
    </div>
  );
}

import { useRef, useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { api, type BuyerOrder, type OrderStatus, type ShopPage } from "../lib/api";
import { t } from "../lib/i18n";
import { tp } from "../lib/i18n-page";
import { etb } from "../lib/money";
import { askToMessage, hapticNotify } from "../lib/telegram";
import { Chev, Failed, ItemThumb, Loading, Notice, OrderItemRow, PageTitle } from "./common";
import { stepTime, useLoad, useRefresh, when } from "../lib/load";
import { OrderReviewPart } from "./MarketViews";
import { OrderProblemPart } from "./ProblemViews";

interface Props {
  code: string;
  page: ShopPage | undefined;
  loadShop: (code: string) => Promise<ShopPage>;
  nav: Nav;
}

const chip = (s: OrderStatus) =>
  s === "delivered" ? "ok" : s === "cancelled" ? "no" : s === "new" ? "wa" : "ac";

/** The buyer's orders at this shop. */
export function OrdersView({ code, page, loadShop, nav }: Props) {
  const w = t();
  const shopData = useLoad(() => (page ? Promise.resolve(page) : loadShop(code)), [code]);
  const type = (page ?? shopData.data)?.shop.type;
  const list = useLoad(() => api<{ orders: BuyerOrder[] }>(`/shops/${code}/orders`), [code]);
  if (list.error) return <Failed text={list.error} retry={list.reload} />;
  if (!list.data) return <Loading />;
  return (
    <div className="app">
      <PageTitle text={w.myOrders} />
      {list.data.orders.length === 0 ? (
        <p className="empty">{w.noOrders}</p>
      ) : (
        <div className="g">
          {list.data.orders.map((o) => (
            <button
              key={o.publicId}
              className="or pic"
              onClick={() => nav.go({ name: "order", code, id: o.publicId })}
            >
              <ItemThumb src={o.items[0]?.photo} type={type} />
              <div className="m">
                <b>{o.items[0]?.productName ?? w.orderNumber(o.number)}</b>
                <div className="v">
                  {[
                    o.items.length > 1 && w.moreItems(o.items.length - 1),
                    w.orderNumber(o.number),
                    when(o.createdAt),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
                <div className="ft">
                  <span>{etb(o.totalSantim)}</span>
                  <span className={`cp ${chip(o.status)}`}>{w.status[o.status]}</span>
                </div>
              </div>
              <Chev />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** One order (picture 1, screen 5): confirmation, progress, updates in this chat, items. */
export function OrderView({
  code,
  id,
  fresh,
  page,
  loadShop,
  nav,
  canMessage,
  onAllowed,
}: Props & { id: string; fresh?: boolean; canMessage: boolean; onAllowed: () => void }) {
  const w = t();
  const shopData = useLoad(() => (page ? Promise.resolve(page) : loadShop(code)), [code]);
  const shopName = (page ?? shopData.data)?.shop.name ?? "";
  const order = useLoad(() => api<BuyerOrder>(`/shops/${code}/orders/${id}`), [code, id]);
  // The shop moves the order on (confirmed, on its way…): keep the page current while it is open.
  useRefresh(() => {
    const s = order.data?.status;
    if (s && s !== "delivered" && s !== "cancelled") order.reload();
  }, 30_000);
  const cancelling = useRef(false);
  const receiving = useRef(false);
  const [asking, setAsking] = useState(false);
  const [askingGot, setAskingGot] = useState(false);
  const [error, setError] = useState("");

  // A failed background refresh keeps the order on screen; only a first load that failed shows the error.
  if (order.error && !order.data) return <Failed text={order.error} retry={order.reload} />;
  const o = order.data;
  if (!o) return <Loading />;

  const steps: OrderStatus[] =
    o.status === "cancelled"
      ? ["new", "cancelled"]
      : [
          "new",
          "confirmed",
          o.fulfilment === "delivery" ? "out_for_delivery" : "ready_for_pickup",
          "delivered",
        ];
  const reached = new Map((o.events ?? []).map((e) => [e.status, e.at]));

  const sayReceived = async () => {
    // One tap at a time: a second while the first is on its way would show an error.
    if (receiving.current) return;
    receiving.current = true;
    setError("");
    try {
      order.setData(await api<BuyerOrder>(`/shops/${code}/orders/${id}/received`, { method: "POST" }));
      hapticNotify("success");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      receiving.current = false;
    }
  };

  const cancel = async () => {
    // A second tap while the first is on its way would show an error on a cancelled order.
    if (cancelling.current) return;
    cancelling.current = true;
    setError("");
    try {
      order.setData(await api<BuyerOrder>(`/shops/${code}/orders/${id}/cancel`, { method: "POST" }));
      hapticNotify("success");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      cancelling.current = false;
      setAsking(false);
    }
  };

  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      {fresh ? (
        <div className="placed">
          <div className="ok-ring">
            <Icon name="check" size={38} stroke={2.6} />
          </div>
          <h1>{w.orderPlaced}</h1>
          <p>{w.placedLine(o.number, shopName, etb(o.totalSantim), o.fulfilment === "pickup")}</p>
        </div>
      ) : (
        <PageTitle text={w.orderNumber(o.number)} />
      )}
      {error && <Notice text={error} error />}

      <div className="gl">{w.progress}</div>
      <div className="g prog">
        {steps.map((s) => (
          <div key={s} className={`it${reached.has(s) ? " on" : ""}`}>
            <div className="pdot">{reached.has(s) && <Icon name="check" size={16} stroke={2.6} />}</div>
            <span>{w.progressStep[s]}</span>
            <em>{reached.has(s) ? stepTime(reached.get(s)!) : ""}</em>
          </div>
        ))}
      </div>

      <div className="g">
        <div className="it kv">
          <div className="tile" style={{ background: "#2aabee" }}>
            <Icon name="chat" size={18} />
          </div>
          <span>{w.updatesInChat}</span>
          {canMessage ? (
            <em>{w.on}</em>
          ) : (
            <button
              style={{ color: "var(--a-ink, var(--a))", fontWeight: 600, fontSize: 16 }}
              onClick={() => void askToMessage().then((ok) => ok && onAllowed())}
            >
              {w.turnOn}
            </button>
          )}
        </div>
      </div>
      <p className="p1note">{canMessage ? w.updatesNote : w.updatesOffNote}</p>

      <div className="gl">{w.items}</div>
      <div className="g nt">
        {o.items.map((i, n) => (
          <OrderItemRow key={n} item={i} type={(page ?? shopData.data)?.shop.type} />
        ))}
        {o.discountSantim > 0 && (
          <div className="it">
            <span>
              {tp().discount}
              {o.discountCode ? ` · ${o.discountCode}` : ""}
            </span>
            <em>− {etb(o.discountSantim)}</em>
          </div>
        )}
        {o.deliveryFeeSantim > 0 && (
          <div className="it">
            <span>
              {w.deliveryFee}
              {o.zoneName ? ` · ${o.zoneName}` : ""}
            </span>
            <em>{etb(o.deliveryFeeSantim)}</em>
          </div>
        )}
        <div className="it">
          <span>
            <strong>{w.total}</strong>
          </span>
          <strong>{etb(o.totalSantim)}</strong>
        </div>
      </div>

      {o.canSayReceived && (
        <>
          {/* It tells the shop at once and can't be taken back, so it asks first. */}
          {askingGot ? (
            <div className="g nt">
              <div className="it">
                <span>{w.gotItConfirm}</span>
              </div>
              <button
                className="it"
                onClick={() => {
                  setAskingGot(false);
                  void sayReceived();
                }}
              >
                <span style={{ color: "var(--a-ink, var(--a))", fontWeight: 600 }}>{w.gotItYes}</span>
              </button>
              <button className="it" onClick={() => setAskingGot(false)}>
                <span>{w.notYet}</span>
              </button>
            </div>
          ) : (
            <div className="g nt">
              <button className="it" onClick={() => setAskingGot(true)}>
                <span style={{ color: "var(--a-ink, var(--a))", fontWeight: 600 }}>{w.gotMyOrder}</span>
              </button>
            </div>
          )}
          <p className="p1note">{w.gotItNote}</p>
        </>
      )}
      {o.received && o.status !== "delivered" && o.status !== "cancelled" && (
        <p className="p1note">{w.toldShopGotIt}</p>
      )}

      <OrderProblemPart code={code} id={id} status={o.status} nav={nav} />
      <OrderReviewPart o={o} code={code} shopName={shopName} nav={nav} />

      {o.canCancel ? (
        asking ? (
          <div className="g nt">
            <div className="it">
              <span>{w.cancelConfirm}</span>
            </div>
            <button
              className="it"
              style={{ color: "var(--red)", fontWeight: 600 }}
              onClick={() => void cancel()}
            >
              <span>{w.cancelOrder}</span>
            </button>
            <button className="it" onClick={() => setAsking(false)}>
              <span>{w.keep}</span>
            </button>
          </div>
        ) : (
          <button className="cx" onClick={() => setAsking(true)}>
            {w.cancelOrder}
          </button>
        )
      ) : (
        o.status !== "delivered" &&
        o.status !== "cancelled" && (
          <p className="empty" style={{ padding: "0 24px 18px" }}>
            {w.callShopToChange}
          </p>
        )
      )}

      <div className="bar">
        <button className="pill grey" onClick={() => nav.backTo({ name: "shop", code })}>
          {w.backToShop}
        </button>
      </div>
    </div>
  );
}

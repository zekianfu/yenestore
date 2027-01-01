import { useEffect, useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import {
  api,
  type LowItem,
  type Me,
  type OrderStatus,
  type PauseState,
  type StaffOrder,
  type StaffOrderRow,
  type Summary,
} from "../lib/api";
import { t } from "../lib/i18n";
import { tp } from "../lib/i18n-page";
import { etb } from "../lib/money";
import { haptic, hapticNotify } from "../lib/telegram";
import {
  Center,
  Chev,
  Failed,
  ItemThumb,
  Loading,
  Notice,
  OrderItemRow,
  PageTitle,
  SearchButton,
} from "./common";
import { stepTime, useLoad, useRefresh, when } from "../lib/load";
import { appendOlder, joinOlder } from "../lib/older";
import { localPhone } from "../lib/admin";
import { useRemembered } from "../lib/remember";

// Picture 3's tabs. "On the way" includes orders ready for pickup at the shop.
const FILTERS: Record<"new" | "confirmed" | "way" | "done", OrderStatus[]> = {
  new: ["new"],
  confirmed: ["confirmed"],
  way: ["out_for_delivery", "ready_for_pickup"],
  done: ["delivered", "cancelled"],
};
const chip = (s: OrderStatus) =>
  s === "delivered" ? "ok" : s === "cancelled" ? "no" : s === "new" ? "ac" : "wa";

/** Owners of more than one shop choose which to manage. */
export function ManagePickView({ me, nav }: { me: Me; nav: Nav }) {
  const w = t();
  if (me.shops.length === 0) return <Center title={w.notAvailable} />;
  return (
    <div className="app">
      <PageTitle text={w.manageShop} />
      <div className="g">
        {me.shops.map((s) => (
          <button
            key={s.code}
            className="it"
            // A shop being set up opens on its checklist, as from the bot.
            onClick={() => nav.go({ name: s.status === "setup" ? "manageSetup" : "manage", code: s.code })}
          >
            <div className="tile" style={{ background: "var(--a)" }}>
              <Icon name="shop" size={18} />
            </div>
            <span>{s.name}</span>
            <em>{w.roleWord[s.role] ?? s.role}</em>
            <Chev />
          </button>
        ))}
      </div>
    </div>
  );
}

/** One of the shop's orders in a list: what was ordered with its photo, then number, buyer and area. */
export function OwnerOrderRow({
  o,
  code,
  nav,
  showStatus,
}: {
  o: StaffOrderRow;
  code: string;
  nav: Nav;
  showStatus: boolean;
}) {
  const w = t();
  return (
    <button className="or pic" onClick={() => nav.go({ name: "manageOrder", code, number: o.number })}>
      <ItemThumb src={o.firstPhoto} type={o.shopType} />
      <div className="m">
        <b>{o.firstItem ?? `#${o.number}`}</b>
        <div className="v">
          {[
            o.moreItems > 0 && w.moreItems(o.moreItems),
            `#${o.number}`,
            o.buyerName,
            o.fulfilment === "delivery" ? (o.zoneName ?? w.delivery) : w.pickup,
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
        <div className="ft">
          <span>{etb(o.totalSantim)}</span>
          {showStatus ? (
            <span className={`cap2 ${chip(o.status)}`}>{w.staffStatus[o.status]}</span>
          ) : (
            <small>{stepTime(o.createdAt)}</small>
          )}
        </div>
      </div>
      <Chev />
    </button>
  );
}

/** How many orders the server sends at a time. */
const PAGE = 50;

/** Owner's orders (picture 3, screen 2): new first, today's totals. Refreshes every 20 seconds. */
export function ManageOrdersView({ code, nav }: { code: string; nav: Nav }) {
  const w = t();
  const [filter, setFilter] = useRemembered<keyof typeof FILTERS>(`manage:${code}:orders:filter`, "new");
  // Searching the shop's orders is on the Search tab.
  const want = `status=${FILTERS[filter].join(",")}`;
  const list = useLoad(
    async () => ({
      want,
      ...(await api<{ orders: StaffOrderRow[]; summary: Summary }>(`/manage/${code}/orders?${want}`)),
    }),
    [code, want],
  );
  const low = useLoad(() => api<{ items: LowItem[] }>(`/manage/${code}/low-stock`), [code]);
  // A paused or closed shop says so above its orders: the team may not know buyers can't order.
  const pause = useLoad(() => api<PauseState>(`/manage/${code}/pause`), [code]);
  const { reload } = list;
  useRefresh(reload, 20_000);
  // Orders past the first 50, added by "Show older". They belong to one tab only.
  // `anchor` is the last row of the first page they were loaded after.
  // `gen` goes up whenever they are cleared or joined again, so a page asked for before that is dropped.
  const [older, setOlder] = useState<{
    want: string;
    anchor: number;
    rows: StaffOrderRow[];
    done: boolean;
    gen: number;
  }>({ want, anchor: 0, rows: [], done: false, gen: 0 });
  const [loadingOlder, setLoadingOlder] = useState(false);
  // The tab a failed "Show older" belongs to: another tab starts clean.
  const [olderFailed, setOlderFailed] = useState<string | null>(null);
  // Rows loaded for another tab or search are not shown under this one while the new ones load.
  const fresh = list.data?.want === want;
  const first = fresh ? list.data!.orders : [];
  const lastFirst = first[first.length - 1]?.id ?? 0;
  // The first page moved (a new order came in, or one left this tab): a row may now sit between
  // it and the older rows. Read one page again from its new end and join the two.
  const stale = older.want === want && older.rows.length > 0 && lastFirst > 0 && older.anchor !== lastFirst;
  useEffect(() => {
    if (!stale) return;
    let alive = true;
    api<{ orders: StaffOrderRow[] }>(`/manage/${code}/orders?${want}&before=${lastFirst}`).then(
      (page) => {
        if (!alive) return;
        setOlder((o) =>
          o.want === want
            ? { want, anchor: lastFirst, gen: o.gen + 1, ...joinOlder(page.orders, o.rows, PAGE, o.done) }
            : o,
        );
      },
      () => {
        // Without the page the older rows can't be trusted to follow on: "Show older" loads them again.
        if (alive) setOlder((o) => ({ want, anchor: lastFirst, rows: [], done: false, gen: o.gen + 1 }));
      },
    );
    return () => {
      alive = false;
    };
  }, [stale, code, want, lastFirst]);

  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;
  const sum = list.data?.summary;
  const extra = older.want === want ? older.rows.filter((o) => o.id < lastFirst) : [];
  const rows = [...first, ...extra];
  const canShowOlder = first.length >= PAGE && !(older.want === want && older.done);
  const showOlder = async () => {
    const last = rows[rows.length - 1];
    if (!last || loadingOlder) return;
    const asked = older.gen;
    setLoadingOlder(true);
    setOlderFailed(null);
    try {
      const page = await api<{ orders: StaffOrderRow[] }>(`/manage/${code}/orders?${want}&before=${last.id}`);
      setOlder((o) => {
        const kept = o.want === want ? o.rows : [];
        // The older rows were joined again while this page was on its way: it is dropped.
        const next = appendOlder(kept, page.orders, last.id, PAGE, o.gen === asked);
        return next ? { want, anchor: kept.length ? o.anchor : lastFirst, gen: o.gen, ...next } : o;
      });
    } catch {
      // The button stays and says so; the next tap tries again.
      setOlderFailed(want);
    } finally {
      setLoadingOlder(false);
    }
  };

  return (
    <div className="app">
      <PageTitle
        text={w.orders}
        right={<SearchButton onClick={() => nav.go({ name: "manageSearch", code })} />}
      />
      {(pause.data?.status === "paused" || pause.data?.status === "closed") && (
        <button className="notice warn tap" onClick={() => nav.go({ name: "managePause", code })}>
          {pause.data.status === "closed" ? w.shopClosedBanner : w.shopPausedBanner}
        </button>
      )}
      <div className="seg">
        {(["new", "confirmed", "way", "done"] as const).map((f) => (
          <button
            key={f}
            className={filter === f ? "s" : ""}
            onClick={() => {
              // Older rows are read again when a tab is opened, so an order that moved into it
              // meanwhile (cancelled late, confirmed late) isn't missing from them.
              if (f !== filter)
                setOlder((o) => ({ want: "", anchor: 0, rows: [], done: false, gen: o.gen + 1 }));
              setFilter(f);
            }}
          >
            {f === "new"
              ? w.newOrders
              : f === "confirmed"
                ? w.confirmedOrders
                : f === "way"
                  ? w.onTheWayOrders
                  : w.doneOrders}
            {f === "new" && sum && sum.newCount > 0 && <em>{sum.newCount}</em>}
          </button>
        ))}
      </div>

      {!fresh && list.error ? (
        <Failed text={list.error} retry={list.reload} />
      ) : !fresh ? (
        <Loading />
      ) : rows.length === 0 ? (
        <p className="empty">{w.noOrdersHere}</p>
      ) : (
        <div className="g">
          {rows.map((o) => (
            <OwnerOrderRow key={o.id} o={o} code={code} nav={nav} showStatus={filter === "done"} />
          ))}
          {canShowOlder && (
            <button className="it" disabled={loadingOlder} onClick={() => void showOlder()}>
              <span style={{ color: "var(--a-ink, var(--a))" }}>
                {loadingOlder ? w.loading : olderFailed === want ? w.loadMoreFailed : w.showOlder}
              </span>
            </button>
          )}
        </div>
      )}

      {sum && (
        <>
          <div className="gl">{w.todaySoFar}</div>
          <div className="g nt">
            <div className="it kv">
              <span>{w.ordersCount}</span>
              <em>{sum.ordersToday}</em>
            </div>
            <div className="it kv">
              <span>{w.deliveredToday}</span>
              <em>{sum.deliveredToday}</em>
            </div>
            <div className="it kv">
              <span>{w.cashCollected}</span>
              <em>{etb(sum.cashToday)}</em>
            </div>
          </div>
        </>
      )}

      {low.data && low.data.items.length > 0 && (
        <>
          <div className="gl">{w.runningLow}</div>
          <div className="g nt">
            {low.data.items.map((i) => (
              <button
                key={`${i.publicId}-${i.options.join("/")}`}
                className="it"
                onClick={() => nav.go({ name: "manageProduct", code, id: i.publicId })}
              >
                <span
                  style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                >
                  {[i.productName, ...i.options].join(" · ")}
                </span>
                <span className={`cap2 ${i.left <= 0 ? "no" : "wa"}`} style={{ flex: "none", margin: 0 }}>
                  {i.left <= 0 ? w.soldOut : w.nLeft(i.left)}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** One order for staff (picture 3, screen 3): only the next step is offered. */
export function ManageOrderView({
  code,
  number,
  canBlock = false,
  onOpenBlocks,
}: {
  code: string;
  number: number;
  /** Owners and managers may block this order's buyer at the shop. */
  canBlock?: boolean;
  onOpenBlocks?: () => void;
}) {
  const w = t();
  const order = useLoad(() => api<StaffOrder>(`/manage/${code}/orders/${number}`), [code, number]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [askingBlock, setAskingBlock] = useState(false);

  if (order.error && !order.data) return <Failed text={order.error} retry={order.reload} />;
  const o = order.data;
  if (!o) return <Loading />;

  const move = async (body: { to: OrderStatus; reason?: string }) => {
    setBusy(true);
    setError("");
    haptic("medium");
    try {
      order.setData(await api<StaffOrder>(`/manage/${code}/orders/${number}/status`, { body }));
      hapticNotify("success");
      setCancelling(false);
      // The third refusal blocks the buyer by itself: read the order again to show it.
      order.reload();
    } catch (err) {
      hapticNotify("error");
      setError(err instanceof Error ? err.message : String(err));
      order.reload();
    } finally {
      setBusy(false);
    }
  };

  const block = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { blockId } = await api<{ blockId: number }>(`/manage/${code}/orders/${number}/block`, {
        method: "POST",
      });
      order.setData({ ...o, buyerBlockId: blockId });
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setAskingBlock(false);
    }
  };

  return (
    <div className="app" style={{ paddingBottom: o.next ? 110 : 40 }}>
      <div className="dt">
        <PageTitle text={w.orderNumber(o.number)} />
        <div className="muted">
          <span className={`cap2 ${chip(o.status)}`}>{w.staffStatus[o.status]}</span>
          {stepTime(o.createdAt)}
        </div>
      </div>
      {error && <Notice text={error} error />}

      <div className="gl">{w.buyer}</div>
      <div className="g nt">
        <div className="it">
          <span>{o.buyerName}</span>
        </div>
        {o.phone && (
          <div className="it">
            <span style={{ userSelect: "all" }}>{localPhone(o.phone)}</span>
            <a className="callb" href={`tel:${o.phone}`} aria-label={w.call}>
              <Icon name="phone" size={16} />
            </a>
          </div>
        )}
        <div className="it">
          <span style={{ padding: "12px 0" }}>
            {o.fulfilment === "delivery"
              ? [o.address, o.zoneName].filter(Boolean).join(", ")
              : `${w.pickup} · ${w.pickupNote}`}
          </span>
        </div>
        {o.note && (
          <div className="it">
            <span style={{ whiteSpace: "pre-line", padding: "12px 0" }}>{o.note}</span>
          </div>
        )}
      </div>

      <div className="gl">{w.items}</div>
      <div className="g nt">
        {o.items.map((i, n) => (
          <OrderItemRow key={n} item={i} type={o.shopType} forShop />
        ))}
        {o.discountSantim > 0 && (
          <div className="it kv">
            <span>
              {tp().discount}
              {o.discountCode ? ` · ${o.discountCode}` : ""}
            </span>
            <em>− {etb(o.discountSantim)}</em>
          </div>
        )}
        {o.deliveryFeeSantim > 0 && (
          <div className="it kv">
            <span>{w.deliveryFee}</span>
            <em>{etb(o.deliveryFeeSantim)}</em>
          </div>
        )}
      </div>
      {o.stockHeldUntil && o.status === "new" && (
        <p className="gl" style={{ marginTop: -10, marginBottom: 10 }}>
          {w.heldUntil(when(o.stockHeldUntil))}
        </p>
      )}
      <div className="collect">
        <span>{w.cashToCollect}</span>
        <b>{etb(o.totalSantim)}</b>
      </div>
      {o.buyerSaidReceivedAt && (
        <div className="g">
          <div className="it kv">
            <span>{w.buyerSaidGotIt}</span>
            <em>{when(o.buyerSaidReceivedAt)}</em>
          </div>
        </div>
      )}

      {o.canCancel &&
        (cancelling ? (
          <>
            <div className="gl">{w.cancelReason}</div>
            <div className="g nt">
              {Object.entries(w.reasons).map(([id, label]) => (
                <button
                  key={id}
                  className="it"
                  disabled={busy}
                  onClick={() => void move({ to: "cancelled", reason: id })}
                >
                  <span style={{ color: "var(--red)" }}>{label}</span>
                </button>
              ))}
              <button className="it" onClick={() => setCancelling(false)}>
                <span>{w.keep}</span>
              </button>
            </div>
          </>
        ) : (
          <button className="cx plain" onClick={() => setCancelling(true)}>
            {w.cancelOrder}
          </button>
        ))}

      {canBlock && o.buyerBlockId !== undefined && (
        <p className="gl" style={{ textAlign: "center" }}>
          {o.buyerBlockId !== null ? (
            <>
              {w.buyerIsBlocked}{" "}
              <button className="linkb" onClick={onOpenBlocks}>
                {w.blockedBuyers}
              </button>
            </>
          ) : askingBlock ? (
            <>
              {w.blockAsk}{" "}
              <button
                className="linkb"
                style={{ color: "var(--red)" }}
                disabled={busy}
                onClick={() => void block()}
              >
                {busy ? w.loading : w.blockYes}
              </button>{" "}
              <button className="linkb grey" disabled={busy} onClick={() => setAskingBlock(false)}>
                {w.cancel}
              </button>
            </>
          ) : (
            <button className="linkb grey" onClick={() => setAskingBlock(true)}>
              {w.blockThisBuyer}
            </button>
          )}
        </p>
      )}

      {o.next && (
        <div className="bar col">
          <button className="pill blue" disabled={busy} onClick={() => void move({ to: o.next! })}>
            {busy ? w.loading : w.next[o.next]}
          </button>
          <p>{o.next === "confirmed" ? w.buyerToldConfirm(o.buyerName) : w.buyerTold(o.buyerName)}</p>
        </div>
      )}
    </div>
  );
}

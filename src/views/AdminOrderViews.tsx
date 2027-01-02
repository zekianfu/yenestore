import { ta } from "../lib/i18n-auctions";
import { Row } from "./MoneyParts";
import { useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import {
  api,
  type AdminBlocks,
  type AdminBuyer,
  type AdminBuyerRow,
  type AdminOrder,
  type AdminOrderRow,
  type AdminOrders,
  type OrderFilter,
} from "../lib/api";
import { localPhone, orderChip, shortWhen } from "../lib/admin";
import { t } from "../lib/i18n";
import { tp } from "../lib/i18n-page";
import { useDebounced, useLoad, when } from "../lib/load";
import { etb } from "../lib/money";
import { haptic, hapticNotify } from "../lib/telegram";
import { Chev, Failed, ItemThumb, Loading, Notice, OrderItemRow, PageTitle, NeedLetters } from "./common";
import { letters } from "../lib/letters";
import { useRemembered } from "../lib/remember";

/**
 * Super admin, step 3d-2: every order on every shop (read only), every buyer, and blocking a
 * phone number on all shops. Only a super admin sees the Block buttons.
 */

const fullName = (p: { firstName: string | null; lastName: string | null }) =>
  [p.firstName, p.lastName].filter(Boolean).join(" ");

/** Waits a moment after the last key before searching. */

/** Every shop's orders. Inside the admin's Search page it shows what matches the search above it. */
export function AdminOrdersView({
  nav,
  status,
  q = "",
  embedded,
}: {
  nav: Nav;
  status?: OrderFilter;
  q?: string;
  embedded?: boolean;
}) {
  const w = t();
  const [filter, setFilter] = useRemembered<OrderFilter>(
    `admin:orders:${embedded ? "search" : "list"}:${status ?? ""}`,
    status ?? "all",
  );
  const search = useDebounced(q);
  const list = useLoad(
    () => api<AdminOrders>(`/admin/orders?status=${filter}&q=${encodeURIComponent(search)}`),
    [filter, search],
  );
  // Older pages belong to the first page they were loaded under; a new first page starts again.
  const [extra, setExtra] = useState<{
    base: AdminOrders | null;
    rows: AdminOrderRow[];
    next: number | null;
  }>({
    base: null,
    rows: [],
    next: null,
  });
  const fresh = list.data !== null && extra.base === list.data;
  const more = fresh ? extra.rows : [];
  const next = fresh ? extra.next : (list.data?.nextBefore ?? null);
  const [loadingMore, setLoadingMore] = useState(false);
  // The list a failed "Show older" belongs to: another filter or search starts clean.
  const [failedFor, setFailedFor] = useState<AdminOrders | null>(null);

  const loadMore = async () => {
    if (!next || !list.data) return;
    const base = list.data;
    setLoadingMore(true);
    setFailedFor(null);
    try {
      const page = await api<AdminOrders>(
        `/admin/orders?status=${filter}&q=${encodeURIComponent(search)}&before=${next}`,
      );
      setExtra({ base, rows: [...more, ...page.orders], next: page.nextBefore });
    } catch {
      hapticNotify("error");
      setFailedFor(base);
    } finally {
      setLoadingMore(false);
    }
  };

  const rows = [...(list.data?.orders ?? []), ...more];
  return (
    <div className={embedded ? undefined : "app wide"}>
      {!embedded && <PageTitle text={w.allOrders} />}
      {/* In Search the box above finds orders in every state, so one row of buttons is enough. */}
      <div className="seg" hidden={embedded}>
        {(["all", "new", "active", "delivered", "cancelled"] as const).map((f) => (
          <button
            key={f}
            className={filter === f ? "s" : ""}
            onClick={() => {
              haptic();
              setFilter(f);
            }}
          >
            {w.orderFilter[f]}
          </button>
        ))}
      </div>
      {list.error && !list.data ? (
        <Failed text={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading />
      ) : rows.length === 0 ? (
        <p className="empty">{w.noOrdersHere}</p>
      ) : (
        <>
          <div className="g">
            {rows.map((o) => (
              <button key={o.id} className="or pic" onClick={() => nav.go({ name: "adminOrder", id: o.id })}>
                <ItemThumb src={o.firstPhoto} type={o.shopType} />
                <div className="m">
                  <b>{o.firstItem ?? `#${o.number}`}</b>
                  <div className="v">
                    {[
                      o.moreItems > 0 && w.moreItems(o.moreItems),
                      `#${o.number}`,
                      o.shopName,
                      o.buyerName,
                      shortWhen(o.createdAt),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                  <div className="ft">
                    <span>{etb(o.totalSantim)}</span>
                    <span className={`cp ${orderChip(o.status)}`}>{w.staffStatus[o.status]}</span>
                  </div>
                </div>
                <Chev />
              </button>
            ))}
          </div>
          {next && (
            <div style={{ padding: "0 16px" }}>
              <button className="pill grey" disabled={loadingMore} onClick={() => void loadMore()}>
                {loadingMore
                  ? w.loading
                  : failedFor !== null && failedFor === list.data
                    ? w.loadMoreFailed
                    : w.showOlder}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** One order on any shop, read only: the shop handles it, staff only look. */
export function AdminOrderView({ id, nav }: { id: number; nav: Nav }) {
  const w = t();
  const order = useLoad(() => api<AdminOrder>(`/admin/orders/${id}`), [id]);
  if (order.error && !order.data) return <Failed text={order.error} retry={order.reload} />;
  const o = order.data;
  if (!o) return <Loading />;
  const masked = (o.phone ?? "").includes("•");

  return (
    <div className="app wide" style={{ paddingBottom: 40 }}>
      <div className="dt">
        <PageTitle text={w.orderNumber(o.number)} />
        <div className="muted">
          <span className={`cp ${orderChip(o.status)}`}>{w.staffStatus[o.status]}</span> · {when(o.createdAt)}
        </div>
      </div>
      {o.blockedEverywhere && <Notice text={w.buyerBlockedEverywhere} error />}

      <div className="cols">
        <div>
          <div className="gl">{w.shopSection}</div>
          <div className="g">
            <button className="it" onClick={() => nav.go({ name: "adminShop", id: o.shop.id })}>
              <span>{o.shop.name}</span>
              <em>{w.shopFilter[o.shop.status] ?? o.shop.status}</em>
              <Chev />
            </button>
          </div>

          <div className="gl">{w.buyer}</div>
          <div className="g lvs">
            <button className="it" onClick={() => nav.go({ name: "adminBuyer", id: o.buyerId })}>
              <span>{o.buyerName}</span>
              <em>{w.seeBuyer}</em>
              <Chev />
            </button>
            {!o.phone ? null : masked ? (
              <div className="it kv">
                <span>{w.phone}</span>
                <em>{o.phone}</em>
              </div>
            ) : (
              <a className="it kv" href={`tel:${o.phone}`}>
                <span>{w.phone}</span>
                <em>{localPhone(o.phone)}</em>
              </a>
            )}
            <div className="it kv">
              <span>{o.fulfilment === "delivery" ? w.delivery : w.pickup}</span>
              <em>
                {o.fulfilment === "delivery"
                  ? [o.zoneName, o.address].filter(Boolean).join(", ")
                  : w.pickupNote}
              </em>
            </div>
            {o.note && (
              <div className="it">
                <span style={{ whiteSpace: "pre-line", padding: "12px 0" }}>{o.note}</span>
              </div>
            )}
          </div>
        </div>

        <div>
          <div className="gl">{w.items}</div>
          <div className="g">
            {o.items.map((i, n) => (
              <OrderItemRow key={n} item={i} type={o.shop.type} />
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
                <span>{w.deliveryFee}</span>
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

          <div className="gl">{w.history}</div>
          <div className="g">
            {[
              ...o.events.map((e) => ({ label: w.staffStatus[e.status], at: e.at })),
              ...(o.buyerSaidReceivedAt ? [{ label: w.buyerSaidGotIt, at: o.buyerSaidReceivedAt }] : []),
            ]
              .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())
              .map((e, n) => (
                <div className="it kv" key={n}>
                  <span>{e.label}</span>
                  <em>{when(e.at)}</em>
                </div>
              ))}
            {o.cancelReason && (
              <div className="it kv">
                <span>{w.cancelReason}</span>
                <em>{w.reasons[o.cancelReason] ?? o.cancelReason}</em>
              </div>
            )}
          </div>
          <p className="gl" style={{ marginTop: -10 }}>
            {w.orderReadOnly}
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Everyone who has ordered. Inside the admin's Search page it shows who matches the search. From the
 * dashboard's "New people" tiles (`joined`), everyone who joined today or this month, ordered or not.
 */
/** Most people one /admin/buyers call returns (PAGE in the server's services/admin-orders.ts). */
const BUYERS_PAGE = 50;

export function AdminBuyersView({
  nav,
  q = "",
  embedded,
  joined,
}: {
  nav: Nav;
  q?: string;
  embedded?: boolean;
  joined?: "today" | "month";
}) {
  const w = t();
  const search = useDebounced(q);
  const list = useLoad(
    () =>
      api<{ buyers: AdminBuyerRow[] }>(
        `/admin/buyers?q=${encodeURIComponent(search)}${joined ? `&joined=${joined}` : ""}`,
      ),
    [search, joined],
  );
  return (
    <div className={embedded ? undefined : "app wide"}>
      {!embedded && (
        <PageTitle
          text={joined === "today" ? w.newPeopleToday : joined === "month" ? w.newPeopleMonth : w.buyers}
        />
      )}
      {!embedded && !joined && (
        <div className="g">
          <button className="it" onClick={() => nav.go({ name: "adminBlocks" })}>
            <div className="tile" style={{ background: "#ff3b30" }}>
              <Icon name="alert" size={18} />
            </div>
            <span>{w.blockedNumbers}</span>
            <Chev />
          </button>
        </div>
      )}
      {list.error && !list.data ? (
        <Failed text={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading />
      ) : list.data.buyers.length === 0 ? (
        <p className="empty">{joined ? w.noNewPeople : w.noBuyers}</p>
      ) : (
        <div className="g">
          {list.data.buyers.map((b) => (
            <button key={b.id} className="or" onClick={() => nav.go({ name: "adminBuyer", id: b.id })}>
              <div className="m">
                <b>{fullName(b)}</b>
                <div className="v">
                  {[b.username ? `@${b.username}` : null, b.phone].filter(Boolean).join(" · ")}
                </div>
                <div className="v">
                  {joined
                    ? `${w.joined(shortWhen(b.joinedAt))} · ${b.orders ? w.ordersAtShops(b.orders, b.shops) : w.noOrdersYet}`
                    : `${w.ordersAtShops(b.orders, b.shops)} · ${shortWhen(b.lastOrderAt)}`}
                </div>
              </div>
              {b.blocked && (
                <div className="rt">
                  <span className="cp no">{w.blocked}</span>
                </div>
              )}
              <Chev />
            </button>
          ))}
        </div>
      )}
      {/* The server sends at most 50 people; say so when the list is full. */}
      {joined && list.data && list.data.buyers.length >= BUYERS_PAGE && (
        <p className="foot">{w.newestOnly(BUYERS_PAGE)}</p>
      )}
    </div>
  );
}

export function AdminBuyerView({ id, nav }: { id: number; nav: Nav }) {
  const w = t();
  const buyer = useLoad(() => api<AdminBuyer>(`/admin/buyers/${id}`), [id]);
  const [asking, setAsking] = useState<"block" | "unblock" | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (buyer.error && !buyer.data) return <Failed text={buyer.error} retry={buyer.reload} />;
  const b = buyer.data;
  if (!b) return <Loading />;

  const act = async () => {
    if (!asking) return;
    setBusy(true);
    setError("");
    haptic("medium");
    try {
      buyer.setData(
        await api<AdminBuyer>(`/admin/buyers/${id}/${asking}`, { body: asking === "block" ? { note } : {} }),
      );
      hapticNotify("success");
      setAsking(null);
      setNote("");
    } catch (err) {
      hapticNotify("error");
      setError(err instanceof Error ? err.message : String(err));
      buyer.reload();
    } finally {
      setBusy(false);
    }
  };

  const phoneRow = (p: string | null, label: string) =>
    p === null ? null : p.includes("•") ? (
      <div className="it kv" key={label + p}>
        <span>{label}</span>
        <em>{p}</em>
      </div>
    ) : (
      <a className="it kv" href={`tel:${p}`} key={label + p}>
        <span>{label}</span>
        <em>{localPhone(p)}</em>
      </a>
    );

  return (
    <div className="app wide" style={{ paddingBottom: b.canChange ? 190 : 40 }}>
      <div className="dt">
        <PageTitle text={fullName(b)} />
        <div className="muted">
          {b.blockedEverywhere && <span className="cp no">{w.blockedEverywhere}</span>}{" "}
          {b.username ? `@${b.username} · ` : ""}
          {w.joined(shortWhen(b.joinedAt))}
        </div>
      </div>
      {error && <Notice text={error} error />}
      {b.blockedEverywhere && !b.blockedByUs && <Notice text={w.numberOnBlockedList} />}
      {!b.blockedEverywhere && b.oldNumberBlocked && <Notice text={w.oldNumberBlocked} />}

      <div className="cols">
        <div>
          <div className="gl">{w.phone}</div>
          <div className="g">
            {phoneRow(b.phone, b.phoneVerified ? w.checkedPhone : w.phone)}
            {b.otherPhones.map((p) => phoneRow(p, w.usedInOrders))}
            {!b.phone && b.otherPhones.length === 0 && (
              <div className="it kv">
                <span>{w.phone}</span>
                <em>–</em>
              </div>
            )}
          </div>

          <div className="gl">{w.numbers}</div>
          <div className="stats">
            <div>
              <b>{b.numbers.all}</b>
              <small>{w.orders}</small>
            </div>
            <div>
              <b>{b.numbers.delivered}</b>
              <small>{w.deliveredWord}</small>
            </div>
            <div>
              <b>{b.numbers.refused}</b>
              <small>{w.refusedWord}</small>
            </div>
          </div>
          {b.numbers.disputed > 0 && (
            <p className="gl" style={{ marginTop: -8 }}>
              {w.disputedNote(b.numbers.disputed)}
            </p>
          )}
          <div className="g">
            <div className="it kv">
              <span>{w.spent}</span>
              <em>{etb(b.numbers.spentSantim)}</em>
            </div>
            <div className="it kv">
              <span>{w.cancelledWord}</span>
              <em>{b.numbers.cancelled}</em>
            </div>
            <div className="it kv">
              <span>{w.shopsOrderedFrom}</span>
              <em>{b.numbers.shops}</em>
            </div>
          </div>

          {b.blocks.length > 0 && (
            <>
              <div className="gl">{w.blocks}</div>
              <div className="g">
                {b.blocks.map((x) => (
                  <div className="it kv" key={x.id}>
                    <span>{x.everywhere ? w.allShopsWord : x.shopName}</span>
                    <em>
                      {x.account ? w.thisAccount : x.phone}
                      {x.everywhere ? "" : ` · ${w.blockReason[x.reason] ?? x.reason}`}
                      {/* A shop's own block (three refused orders) has no other way out. */}
                      {!x.everywhere && b.canChange && (
                        <button
                          className="linkb"
                          style={{ marginLeft: 10 }}
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            setError("");
                            try {
                              await api(`/admin/blocks/${x.id}`, { method: "DELETE" });
                              hapticNotify("success");
                            } catch (err) {
                              hapticNotify("error");
                              setError(err instanceof Error ? err.message : String(err));
                            } finally {
                              setBusy(false);
                              buyer.reload();
                            }
                          }}
                        >
                          {w.remove}
                        </button>
                      )}
                    </em>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div>
          <div className="gl">{w.recentOrders}</div>
          <div className="g">
            {b.recentOrders.map((o) => (
              <button key={o.id} className="or" onClick={() => nav.go({ name: "adminOrder", id: o.id })}>
                <div className="m">
                  <b>
                    #{o.number} · {o.shopName}
                  </b>
                  <div className="v">{shortWhen(o.createdAt)}</div>
                </div>
                <div className="rt">
                  <b>{etb(o.totalSantim)}</b>
                  <span className={`cp ${orderChip(o.status)}`}>{w.staffStatus[o.status]}</span>
                </div>
                <Chev />
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="g">
        <Row
          icon="block"
          colour="#8e8e93"
          label={ta().bans}
          onClick={() => nav.go({ name: "adminBans", user: id, title: fullName(b) || `#${id}` })}
        />
      </div>

      {b.canChange && (
        <div className="bar col">
          {asking ? (
            <>
              <p style={{ fontSize: 14.5, color: "var(--ink)", textAlign: "left" }}>
                {asking === "block" ? w.blockLead : w.unblockLead}
              </p>
              {asking === "block" && (
                <>
                  <textarea
                    className="reason"
                    rows={2}
                    value={note}
                    maxLength={300}
                    placeholder={w.blockReasonHint}
                    onChange={(e) => setNote(e.target.value)}
                  />
                  <NeedLetters text={note} min={5} />
                </>
              )}
              <div className="pair">
                <button className="pill grey" disabled={busy} onClick={() => setAsking(null)}>
                  {w.cancel}
                </button>
                <button
                  className={`pill ${asking === "block" ? "red" : "blue"}`}
                  disabled={busy || (asking === "block" && letters(note) < 5)}
                  onClick={() => void act()}
                >
                  {busy ? w.loading : asking === "block" ? w.blockNow : w.unblockNow}
                </button>
              </div>
            </>
          ) : b.blockedByUs ? (
            <button className="pill blue" onClick={() => setAsking("unblock")}>
              {w.unblockEverywhere}
            </button>
          ) : (
            <button className="pill grey danger" onClick={() => setAsking("block")}>
              {w.blockEverywhere}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Numbers blocked on all shops; a super admin can add one or take one off. */
export function AdminBlocksView() {
  const w = t();
  const list = useLoad(() => api<AdminBlocks>("/admin/blocks"), []);
  const [adding, setAdding] = useState(false);
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState<number | null>(null);
  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;
  const d = list.data;
  if (!d) return <Loading />;

  const run = async (call: () => Promise<AdminBlocks>) => {
    setBusy(true);
    setError("");
    try {
      list.setData(await call());
      hapticNotify("success");
      setAdding(false);
      setPhone("");
      setNote("");
      setRemoving(null);
    } catch (err) {
      hapticNotify("error");
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app wide" style={{ paddingBottom: d.canChange ? 200 : 40 }}>
      <PageTitle text={w.blockedNumbers} />
      <p className="gl">{w.blockedNumbersLead}</p>
      {error && <Notice text={error} error />}
      {d.blocks.length === 0 ? (
        <p className="empty">{w.noBlocks}</p>
      ) : (
        <div className="g">
          {d.blocks.map((x) => (
            <div className="it kv" key={x.id}>
              <span>{x.phone ? localPhone(x.phone) : fullName(x) || w.thisAccount}</span>
              <em>
                {x.phone && x.firstName ? `${fullName(x)} · ` : ""}
                {shortWhen(x.createdAt)}
              </em>
              {d.canChange &&
                (removing === x.id ? (
                  <button
                    className="cp no"
                    style={{ flex: "none" }}
                    disabled={busy}
                    onClick={() =>
                      void run(() => api<AdminBlocks>(`/admin/blocks/${x.id}`, { method: "DELETE" }))
                    }
                  >
                    {w.removeNow}
                  </button>
                ) : (
                  <button className="linkb" style={{ flex: "none" }} onClick={() => setRemoving(x.id)}>
                    {w.remove}
                  </button>
                ))}
            </div>
          ))}
        </div>
      )}

      {d.canChange && (
        <div className="bar col">
          {adding ? (
            <>
              <div className="g" style={{ margin: "0 0 10px" }}>
                <div className="it">
                  <label>{w.phone}</label>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={phone}
                    placeholder={w.phoneHint}
                    maxLength={20}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
              </div>
              <textarea
                className="reason"
                rows={2}
                value={note}
                maxLength={300}
                placeholder={w.blockReasonHint}
                onChange={(e) => setNote(e.target.value)}
              />
              <NeedLetters text={note} min={5} />
              <div className="pair">
                <button className="pill grey" disabled={busy} onClick={() => setAdding(false)}>
                  {w.cancel}
                </button>
                <button
                  className="pill red"
                  disabled={busy || !phone.trim() || letters(note) < 5}
                  onClick={() => void run(() => api<AdminBlocks>("/admin/blocks", { body: { phone, note } }))}
                >
                  {busy ? w.loading : w.blockNow}
                </button>
              </div>
            </>
          ) : (
            <button className="pill grey danger" onClick={() => setAdding(true)}>
              {w.blockANumber}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { api, type AdminShop, type AdminShopRow, type Dashboard, type Me, type ShopFilter } from "../lib/api";
import { t } from "../lib/i18n";
import { ta } from "../lib/i18n-auctions";
import { tdp } from "../lib/i18n-deposit";
import { ts } from "../lib/i18n-sell";
import { useLoad, useRefresh, when } from "../lib/load";
import { amount, etb } from "../lib/money";
import { haptic, hapticNotify } from "../lib/telegram";
import { localPhone, orderChip, shortWhen } from "../lib/admin";
import { kindColour, kindName, useKinds } from "../lib/kinds";
import { Chev, Failed, Loading, Notice, PageTitle, NeedLetters } from "./common";
import { letters } from "../lib/letters";
import { tds } from "../lib/i18n-deals";
import { initials } from "../lib/initials";
import { AdminShopBillingCard } from "./BillingViews";
import { AdminShopBadgeCard } from "./VerifyViews";
import { useRemembered } from "../lib/remember";

/** Super admin (step 3d): the dashboard, every shop, and pausing or closing a shop. */

const SHOP_CHIP: Record<string, string> = { open: "ok", setup: "ac", paused: "wa", closed: "no" };
const where = (r: { area: string | null; city: string | null }) =>
  [r.city, r.area].filter(Boolean).join(", ");

export function ShopTile({
  name,
  logoUrl,
  colour,
}: {
  name: string;
  logoUrl: string | null;
  colour: string;
}) {
  return logoUrl ? (
    <img className="tile av pic" src={logoUrl} alt="" style={{ objectFit: "cover" }} />
  ) : (
    <div className="tile av" style={{ background: colour }}>
      {initials(name)}
    </div>
  );
}

/** The admin's first page: today's and this month's numbers, then where to go. */
export function AdminHomeView({ me, nav }: { me: Me; nav: Nav }) {
  const w = t();
  const d = useLoad(() => api<Dashboard>("/admin/dashboard"), []);
  const { reload } = d;
  useRefresh(reload, 60_000);
  if (d.error && !d.data) return <Failed text={d.error} retry={d.reload} />;
  if (!d.data) return <Loading />;
  const x = d.data;
  const reviews = me.platformRole === "super_admin" || me.platformRole === "reviewer";

  // Numbers only: the lists are in the bottom bar (Requests, Search, Shops) and in the menu.
  return (
    <div className="app wide">
      <PageTitle text={w.dashboard} />
      <div className="cols">
        <div>
          {/* Number tiles, two to a row, each its own card (admin.png, 27 Dec). */}
          <div className="gl">{w.today}</div>
          <div className="tiles">
            <div>
              <small>{w.orders}</small>
              <b>{x.today.orders}</b>
            </div>
            <div>
              <small>{w.sales}</small>
              <b>{amount(x.today.salesSantim)}</b>
            </div>
            <button onClick={() => nav.go({ name: "adminBuyers", joined: "today" })}>
              <small>{w.newPeople}</small>
              <b>{x.today.newPeople}</b>
            </button>
          </div>
          <div className="gl">{w.thisMonth}</div>
          <div className="tiles">
            <div>
              <small>{w.orders}</small>
              <b>{x.month.orders}</b>
            </div>
            <div>
              <small>{w.sales}</small>
              <b>{amount(x.month.salesSantim)}</b>
            </div>
            <button onClick={() => nav.go({ name: "adminBuyers", joined: "month" })}>
              <small>{w.newPeople}</small>
              <b>{x.month.newPeople}</b>
            </button>
          </div>
        </div>
        <div>
          <div className="gl">{w.waitingNow}</div>
          <div className="g nt">
            <button className="it kv" onClick={() => nav.go({ name: "adminOrders", status: "new" })}>
              <span>{w.ordersWaitingShop}</span>
              <em>{x.ordersWaiting}</em>
              <Chev />
            </button>
            {reviews && (
              <button className="it kv" onClick={() => nav.replace({ name: "adminRequests" })}>
                <span>{w.newShopRequests}</span>
                <em>{x.requests.new}</em>
                <Chev />
              </button>
            )}
            <button className="it kv" onClick={() => nav.go({ name: "adminBuyerReports" })}>
              <span>{w.buyerReports}</span>
              <em>{x.openReports}</em>
              <Chev />
            </button>
            {reviews && (
              <button className="it kv" onClick={() => nav.go({ name: "adminVerifyList" })}>
                <span>{w.badgeRequests}</span>
                <em>{x.badgeRequests}</em>
                <Chev />
              </button>
            )}
            {reviews && Boolean(x.payments) && (
              <button className="it kv" onClick={() => nav.go({ name: "adminPayments" })}>
                <span>{tdp().paymentsWait}</span>
                <em>{x.payments}</em>
                <Chev />
              </button>
            )}
            {Boolean(x.toDecide) && (
              <button className="it kv" onClick={() => nav.go({ name: "adminBans" })}>
                <span>{tdp().decideWait}</span>
                <em>{x.toDecide}</em>
                <Chev />
              </button>
            )}
            {reviews && Boolean(x.dealItems) && (
              <button className="it kv" onClick={() => nav.go({ name: "adminDeals" })}>
                <span>{tds().dealItemsToCheck}</span>
                <em>{x.dealItems}</em>
                <Chev />
              </button>
            )}
            <button className="it kv" onClick={() => nav.go({ name: "adminThings" })}>
              <span>{ts().toCheck}</span>
              <em>{x.things}</em>
              <Chev />
            </button>
            <button className="it kv" onClick={() => nav.go({ name: "adminProblems" })}>
              <span>{ts().orderProblems}</span>
              <em>{x.problems}</em>
              <Chev />
            </button>
            {x.stuck > 0 && (
              <button className="it kv" onClick={() => nav.go({ name: "adminStuck" })}>
                <span>{w.stuckRow}</span>
                <em className="red-text">{x.stuck}</em>
                <Chev />
              </button>
            )}
          </div>
          <div className="gl">{w.shopsTab}</div>
          <div className="g nt">
            {(["open", "setup", "paused", "closed"] as const).map((s) => (
              <button
                key={s}
                className="it kv"
                onClick={() => nav.replace({ name: "adminShops", status: s })}
              >
                <span>{w.shopFilter[s]}</span>
                <em>{x.shops[s]}</em>
                <Chev />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Every shop. Inside the admin's Search page it shows the shops that match the search. */
export function AdminShopsView({
  nav,
  status,
  q = "",
  embedded,
}: {
  nav: Nav;
  status?: ShopFilter;
  q?: string;
  embedded?: boolean;
}) {
  const kinds = useKinds();
  const w = t();
  const [filter, setFilter] = useRemembered<ShopFilter>(
    `admin:shops:${embedded ? "search" : "list"}:${status ?? ""}`,
    status ?? "all",
  );
  // Its own search box on the Shops page (admin.png, 27 Dec); inside Search, that page's box.
  const [typed, setTyped] = useRemembered("admin:shops:q", "");
  const source = embedded ? q : typed;
  const [query, setQuery] = useState(source.trim());
  useEffect(() => {
    const id = setTimeout(() => setQuery(source.trim()), 300);
    return () => clearTimeout(id);
  }, [source]);
  const list = useLoad(
    () => api<{ shops: AdminShopRow[] }>(`/admin/shops?status=${filter}&q=${encodeURIComponent(query)}`),
    [filter, query],
  );

  return (
    <div className={embedded ? undefined : "app wide"}>
      {!embedded && <PageTitle text={w.allShops} />}
      {!embedded && (
        <label className="search">
          <Icon name="search" size={17} />
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={w.searchShopsHint}
            aria-label={w.searchShopsHint}
            enterKeyHint="search"
            maxLength={60}
          />
        </label>
      )}
      <div className="seg" hidden={embedded}>
        {(["all", "open", "setup", "paused", "closed"] as const).map((s) => (
          <button
            key={s}
            className={filter === s ? "s" : ""}
            onClick={() => {
              haptic();
              setFilter(s);
            }}
          >
            {w.shopFilterShort[s]}
          </button>
        ))}
      </div>
      {list.error && !list.data ? (
        <Failed text={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading />
      ) : list.data.shops.length === 0 ? (
        <p className="empty">{w.noShops}</p>
      ) : (
        // Each shop in its own card (owner, 27 Dec: "make shop list separate cards").
        <div className="cards">
          {list.data.shops.map((s) => (
            <div key={s.id} className="g">
              <button className="or" onClick={() => nav.go({ name: "adminShop", id: s.id })}>
                <ShopTile
                  name={s.name}
                  logoUrl={s.logoUrl}
                  colour={s.accentColor || kindColour(s.type, kinds)}
                />
                <div className="m">
                  <b>{s.name}</b>
                  <div className="v">
                    {[kindName(s.type, kinds), w.ordersThisMonth(s.ordersMonth)].join(" · ")}
                  </div>
                  {where(s) && <div className="v">{where(s)}</div>}
                </div>
                <div className="rt">
                  <span className={`cp ${SHOP_CHIP[s.status]}`}>{w.shopFilter[s.status]}</span>
                </div>
                <Chev />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

type Change = "pause" | "close" | "reopen";

export function AdminShopView({ id, nav }: { id: number; nav: Nav }) {
  const kinds = useKinds();
  const w = t();
  const shop = useLoad(() => api<AdminShop>(`/admin/shops/${id}`), [id]);
  const [change, setChange] = useState<Change | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (shop.error && !shop.data) return <Failed text={shop.error} retry={shop.reload} />;
  const s = shop.data;
  if (!s) return <Loading />;

  const send = async (action: Change) => {
    setBusy(true);
    setError("");
    haptic("medium");
    try {
      shop.setData(
        await api<AdminShop>(`/admin/shops/${id}/status`, {
          body: { action, note: action === "reopen" ? null : note.trim() || null },
        }),
      );
      hapticNotify("success");
      setChange(null);
      setNote("");
    } catch (err) {
      hapticNotify("error");
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const byUs = s.statusBy === "platform";
  const banner =
    s.status === "paused"
      ? byUs
        ? w.pausedByUs
        : s.statusBy === "billing"
          ? w.pausedForPlan
          : w.pausedByOwner
      : s.status === "closed" && byUs
        ? w.closedByUs
        : null;
  const canPause = s.status === "open";
  const canClose = s.status !== "closed";
  const canReopen = byUs && (s.status === "paused" || s.status === "closed");

  return (
    <div className="app wide" style={{ paddingBottom: s.canChange ? 190 : 40 }}>
      <div className="who">
        <ShopTile name={s.name} logoUrl={s.logoUrl} colour={s.accentColor} />
        <h1>{s.name}</h1>
        <p>
          {s.deletedAt ? (
            <span className="cp no">{w.deletedChip}</span>
          ) : (
            <span className={`cp ${SHOP_CHIP[s.status]}`}>{w.shopFilter[s.status]}</span>
          )}{" "}
          {kindName(s.type, kinds)}
        </p>
      </div>
      {error && <Notice text={error} error />}
      {s.deletedAt ? (
        <div className="g">
          <div className="it policy">
            <div className="tile" style={{ background: "#ff3b30" }}>
              <Icon name="alert" size={18} />
            </div>
            <div>
              <span>{w.shopDeletedOn(when(s.deletedAt))}</span>
              {s.statusNote && (
                <p>
                  {w.reasonGiven}: {s.statusNote}
                </p>
              )}
            </div>
          </div>
        </div>
      ) : (
        banner && (
          <div className="g">
            <div className="it policy">
              <div className="tile" style={{ background: "#ff9500" }}>
                <Icon name="alert" size={18} />
              </div>
              <div>
                <span>{banner}</span>
                {s.statusNote && (
                  <p>
                    {w.reasonGiven}: {s.statusNote}
                  </p>
                )}
              </div>
            </div>
          </div>
        )
      )}

      <div className="cols">
        <div>
          <div className="gl">{w.shopSection}</div>
          <div className="g">
            {s.link && (
              <div className="it">
                <span className="linkline">{s.link.replace(/^https:\/\//, "")}</span>
              </div>
            )}
            <div className="it kv">
              <span>{w.whereLabel}</span>
              <em>{where(s) || "–"}</em>
            </div>
            <div className="it kv">
              <span>{w.shopPhoneLabel}</span>
              <em>{localPhone(s.phone)}</em>
            </div>
            <div className="it kv">
              <span>{w.joinedOn}</span>
              <em>{when(s.createdAt)}</em>
            </div>
            {s.openedAt && (
              <div className="it kv">
                <span>{w.openedOn}</span>
                <em>{when(s.openedAt)}</em>
              </div>
            )}
            {s.requestId && (
              <button className="it" onClick={() => nav.go({ name: "adminRequest", id: s.requestId! })}>
                <span>{w.theirApplication}</span>
                <Chev />
              </button>
            )}
            {!s.deletedAt && (s.status === "open" || s.status === "paused") && (
              <button className="it" onClick={() => nav.go({ name: "shop", code: s.code })}>
                <span>{w.openAsBuyer}</span>
                <Chev />
              </button>
            )}
            <button
              className="it"
              onClick={() => nav.go({ name: "adminShopReviews", id: s.id, shopName: s.name })}
            >
              <span>{w.reviewsWord}</span>
              <Chev />
            </button>
            <button className="it" onClick={() => nav.go({ name: "adminBans", shop: s.id, title: s.name })}>
              <span>{ta().bans}</span>
              <Chev />
            </button>
          </div>

          <div className="gl">{w.ownerLabel}</div>
          <div className="g">
            <div className="it kv">
              <span>{s.owner?.name ?? "–"}</span>
              <em>{s.owner?.username ? `@${s.owner.username}` : ""}</em>
            </div>
            <div className="it kv">
              <span>{w.phone}</span>
              <em>{localPhone(s.owner?.phone)}</em>
            </div>
            <div className="it kv">
              <span>{w.team}</span>
              <em>{w.teamPeople(s.teamSize)}</em>
            </div>
          </div>
        </div>

        <div>
          <div className="gl">{w.numbers}</div>
          <div className="g">
            {s.deletedAt ? (
              <div className="it kv">
                <span>{w.products}</span>
                <em>{w.productsShowing(s.products.active, s.products.total)}</em>
              </div>
            ) : (
              <button
                className="it kv"
                onClick={() =>
                  nav.go({
                    name: "adminShopProducts",
                    id: s.id,
                    shopName: s.name,
                    shopType: s.type,
                    canDelete: s.canDelete,
                  })
                }
              >
                <span>{w.products}</span>
                <em>{w.productsShowing(s.products.active, s.products.total)}</em>
                <Chev />
              </button>
            )}
            <div className="it kv">
              <span>{w.waitingOrders}</span>
              <em>{s.orders.waiting}</em>
            </div>
            <div className="it kv">
              <span>{w.inProgressOrders}</span>
              <em>{s.orders.inProgress}</em>
            </div>
            <div className="it kv">
              <span>{w.deliveredThisMonth}</span>
              <em>{s.orders.deliveredMonth}</em>
            </div>
            <div className="it kv">
              <span>{w.salesThisMonth}</span>
              <em>{etb(s.orders.salesMonth)}</em>
            </div>
            <div className="it kv">
              <span>{w.cancelledThisMonth}</span>
              <em>{s.orders.cancelledMonth}</em>
            </div>
          </div>

          <AdminShopBillingCard
            shopId={s.id}
            billing={s.billing}
            canChange={s.canChange}
            onChanged={shop.reload}
          />

          <AdminShopBadgeCard s={s} onChanged={shop.setData} />

          {s.recentOrders.length > 0 && (
            <>
              <div className="gl">{w.recentOrders}</div>
              <div className="g">
                {s.recentOrders.map((o) => (
                  <button
                    className="it kv"
                    key={o.id}
                    onClick={() => nav.go({ name: "adminOrder", id: o.id })}
                  >
                    <span>
                      #{o.number}{" "}
                      <span className={`cp ${orderChip(o.status)}`}>{w.staffStatus[o.status]}</span>
                    </span>
                    <em>
                      {etb(o.totalSantim)} · {shortWhen(o.createdAt)}
                    </em>
                    <Chev />
                  </button>
                ))}
              </div>
            </>
          )}

          {s.history.length > 0 && (
            <>
              <div className="gl">{w.history}</div>
              <div className="g">
                {s.history.map((h, i) => (
                  <div className="it kv" key={i}>
                    <span>{w.historyAction[h.action] ?? h.action}</span>
                    <em>{[h.actor, shortWhen(h.createdAt)].filter(Boolean).join(" · ")}</em>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {s.canDelete && (
        <div className="g" style={{ marginTop: 24 }}>
          <button className="it" onClick={() => nav.go({ name: "adminShopDelete", id: s.id })}>
            <span className="red-text">{w.deleteShop}</span>
            <Chev />
          </button>
        </div>
      )}

      {!s.canChange && !s.deletedAt && <p className="gl">{w.viewOnly}</p>}

      {s.canChange && (
        <div className="bar col">
          {change === "pause" || change === "close" ? (
            <>
              <p style={{ fontSize: 14.5, color: "var(--ink)", textAlign: "left" }}>
                {change === "pause" ? w.pauseLead : w.closeLead}
              </p>
              <textarea
                className="reason"
                rows={2}
                value={note}
                maxLength={300}
                placeholder={w.reasonForOwner}
                onChange={(e) => setNote(e.target.value)}
              />
              <NeedLetters text={note} min={5} />
              <div className="pair">
                <button className="pill grey" disabled={busy} onClick={() => setChange(null)}>
                  {w.cancel}
                </button>
                <button
                  className="pill red"
                  disabled={busy || letters(note) < 5}
                  onClick={() => void send(change)}
                >
                  {busy ? w.loading : change === "pause" ? w.pauseNow : w.closeNow}
                </button>
              </div>
            </>
          ) : change === "reopen" ? (
            <>
              <p style={{ fontSize: 14.5, color: "var(--ink)" }}>{w.reopenConfirm(s.name)}</p>
              <div className="pair">
                <button className="pill grey" disabled={busy} onClick={() => setChange(null)}>
                  {w.cancel}
                </button>
                <button className="pill blue" disabled={busy} onClick={() => void send("reopen")}>
                  {busy ? w.loading : w.reopenNow}
                </button>
              </div>
            </>
          ) : (
            <>
              {canReopen && (
                <button className="pill blue" onClick={() => setChange("reopen")}>
                  {w.reopenShop}
                </button>
              )}
              <div className="pair">
                {canPause && (
                  <button className="pill grey" onClick={() => setChange("pause")}>
                    {w.pauseShop}
                  </button>
                )}
                {canClose && (
                  <button className="pill grey danger" onClick={() => setChange("close")}>
                    {w.closeShop}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

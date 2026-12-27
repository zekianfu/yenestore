import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { api, type CatalogueSetup, type ManageProductRow, type Me, type StaffOrderRow } from "../lib/api";
import { t } from "../lib/i18n";
import { useDebounced, useLoad } from "../lib/load";
import { haptic } from "../lib/telegram";
import { AdminBuyersView, AdminOrdersView } from "./AdminOrderViews";
import { AdminShopsView } from "./AdminShopViews";
import { Failed, Loading, PageTitle } from "./common";
import { OwnerOrderRow } from "./ManageViews";
import { OwnerProductRow } from "./ProductAdmin";
import { useRemembered } from "../lib/remember";

function SearchBox({ q, setQ, placeholder }: { q: string; setQ: (q: string) => void; placeholder: string }) {
  return (
    <label className="search">
      <Icon name="search" size={17} />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={placeholder}
        enterKeyHint="search"
        maxLength={60}
      />
    </label>
  );
}

/** The owner's Search tab: one box for the shop's orders and products. */
export function ManageSearchView({ code, nav }: { code: string; me: Me; nav: Nav }) {
  const w = t();
  const [q, setQ] = useRemembered(`manage:${code}:search:q`, "");
  const [kind, setKind] = useRemembered<"orders" | "products">(`manage:${code}:search:kind`, "orders");
  const search = useDebounced(q.trim());
  // Every team member may look through the shop's orders and products.
  const shown = kind;
  // Each answer carries the search it belongs to, so rows for an older search never show as the
  // answer to a newer one (and an error for the newer one is not hidden behind them).
  const want = `${shown}:${search}`;
  const orders = useLoad(
    async () =>
      shown === "orders" && search
        ? {
            want,
            rows: (
              await api<{ orders: StaffOrderRow[] }>(`/manage/${code}/orders?q=${encodeURIComponent(search)}`)
            ).orders,
          }
        : null,
    [code, want],
  );
  const products = useLoad(
    async () =>
      shown === "products" && search
        ? {
            want,
            rows: (
              await api<{ products: ManageProductRow[] }>(
                `/manage/${code}/products?q=${encodeURIComponent(search)}`,
              )
            ).products,
          }
        : null,
    [code, want],
  );
  const setup = useLoad(() => api<CatalogueSetup>(`/manage/${code}/catalogue`), [code]);
  const now = shown === "orders" ? orders : products;
  const fresh = now.data?.want === want;

  return (
    <div className="app">
      <PageTitle text={w.search} />
      <SearchBox q={q} setQ={setQ} placeholder={w.searchThisShop} />
      <div className="seg">
        {(["orders", "products"] as const).map((k) => (
          <button
            key={k}
            className={shown === k ? "s" : ""}
            onClick={() => {
              haptic();
              setKind(k);
            }}
          >
            {k === "orders" ? w.orders : w.products}
          </button>
        ))}
      </div>
      {!search ? (
        <p className="empty">{w.typeToSearch}</p>
      ) : !fresh && now.error ? (
        <Failed text={now.error} retry={now.reload} />
      ) : !fresh ? (
        <Loading />
      ) : shown === "orders" && orders.data ? (
        orders.data.rows.length === 0 ? (
          <p className="empty">{w.noResults}</p>
        ) : (
          <div className="g">
            {orders.data.rows.map((o) => (
              <OwnerOrderRow key={o.id} o={o} code={code} nav={nav} showStatus />
            ))}
          </div>
        )
      ) : products.data && products.data.rows.length > 0 ? (
        // Each product in its own card, with its photo (owner, 27 Dec).
        <div className="cards">
          {products.data.rows.map((p) => (
            <div className="g" key={p.publicId}>
              <OwnerProductRow p={p} type={setup.data?.type ?? "general"} code={code} nav={nav} />
            </div>
          ))}
        </div>
      ) : (
        <p className="empty">{w.noResults}</p>
      )}
    </div>
  );
}

/** The admin's Search tab: one box for every shop's orders, the shops, and the buyers. */
export function AdminSearchView({ nav }: { nav: Nav }) {
  const w = t();
  const [q, setQ] = useRemembered("admin:search:q", "");
  const [kind, setKind] = useRemembered<"orders" | "shops" | "buyers">("admin:search:kind", "orders");
  return (
    <div className="app wide">
      <PageTitle text={w.search} />
      <SearchBox q={q} setQ={setQ} placeholder={w.searchEverything} />
      <div className="seg">
        {(["orders", "shops", "buyers"] as const).map((k) => (
          <button
            key={k}
            className={kind === k ? "s" : ""}
            onClick={() => {
              haptic();
              setKind(k);
            }}
          >
            {k === "orders" ? w.orders : k === "shops" ? w.shopsTab : w.buyers}
          </button>
        ))}
      </div>
      {kind === "orders" ? (
        <AdminOrdersView nav={nav} q={q} embedded />
      ) : kind === "shops" ? (
        <AdminShopsView nav={nav} q={q} embedded />
      ) : (
        <AdminBuyersView nav={nav} q={q} embedded />
      )}
    </div>
  );
}

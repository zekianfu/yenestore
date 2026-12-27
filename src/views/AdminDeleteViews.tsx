import { useState } from "react";
import type { Nav } from "../App";
import { api, ApiError, type AdminShop, type ManageProductRow } from "../lib/api";
import { t } from "../lib/i18n";
import { useDebounced, useLoad, when } from "../lib/load";
import { etb } from "../lib/money";
import { haptic, hapticNotify } from "../lib/telegram";
import { letters } from "../lib/letters";
import { useKinds, kindFor } from "../lib/kinds";
import { Failed, Loading, NeedLetters, Notice, PageTitle, Toast } from "./common";
import { Field } from "./FormParts";
import { Icon, ProductArt } from "../components/Icon";

/**
 * The super admin deletes a shop for good, or one product of any shop (owner, 27 Dec). A shop's
 * records stay (orders, payments) as "Deleted shop"; the name must be typed to confirm.
 */

/** As the server compares names: case, outer and repeated spaces ignored. */
const sameName = (a: string, b: string) => {
  const n = (s: string) => s.trim().replace(/\s+/g, " ").toLocaleLowerCase();
  return n(a) === n(b);
};

export function AdminShopDeleteView({ id, nav }: { id: number; nav: Nav }) {
  const w = t();
  const shop = useLoad(() => api<AdminShop>(`/admin/shops/${id}`), [id]);
  const [note, setNote] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (shop.error && !shop.data) return <Failed text={shop.error} retry={shop.reload} />;
  const s = shop.data;
  if (!s) return <Loading />;
  if (!s.canDelete)
    return (
      <div className="app">
        <PageTitle text={w.deleteShop} />
        <Notice text={s.deletedAt ? w.shopDeletedOn(when(s.deletedAt)) : w.viewOnly} />
      </div>
    );

  const open = s.orders.waiting + s.orders.inProgress;
  const ready = letters(note) >= 5 && sameName(typed, s.name);

  const remove = async () => {
    setBusy(true);
    setError("");
    haptic("medium");
    try {
      await api(`/admin/shops/${id}/delete`, { body: { confirmName: typed, note: note.trim() } });
      hapticNotify("success");
      // The shop's page shows it deleted when it opens again.
      nav.back();
    } catch (err) {
      hapticNotify("error");
      // Someone else deleted it a moment ago: back to its page, which shows it deleted.
      if (err instanceof ApiError && err.status === 409) {
        const fresh = await api<AdminShop>(`/admin/shops/${id}`).catch(() => null);
        if (fresh?.deletedAt) {
          nav.back();
          return;
        }
      }
      window.scrollTo(0, 0);
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <div className="app" style={{ paddingBottom: 140 }}>
      <PageTitle text={w.deleteShop} />
      {error && <Notice text={error} error />}
      <div className="gl">{w.deleteWillHappen}</div>
      <div className="g">
        {[w.deleteGone(s.name), w.deleteOrders(open), w.deleteWiped, w.deleteKept, w.deleteMoney].map(
          (line) => (
            <div className="it" key={line} style={{ paddingTop: 11, paddingBottom: 11 }}>
              <span style={{ whiteSpace: "normal" }}>{line}</span>
            </div>
          ),
        )}
        <div className="it" style={{ paddingTop: 11, paddingBottom: 11 }}>
          <span className="red-text" style={{ whiteSpace: "normal", fontWeight: 600 }}>
            {w.deleteForever}
          </span>
        </div>
      </div>
      <div className="fqs">
        <Field label={w.reasonForOwner} htmlFor="del-reason">
          <textarea
            id="del-reason"
            className="fq-in fq-area"
            rows={3}
            value={note}
            maxLength={300}
            onChange={(e) => setNote(e.target.value)}
          />
          <NeedLetters text={note} min={5} />
        </Field>
        <Field label={w.typeNameToConfirm(s.name)} htmlFor="del-name">
          <input
            id="del-name"
            className="fq-in"
            value={typed}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={120}
            onChange={(e) => setTyped(e.target.value)}
          />
        </Field>
      </div>
      <div className="bar col">
        <button className="pill red" disabled={busy || !ready} onClick={() => void remove()}>
          {busy ? w.loading : w.deleteShopNow}
        </button>
      </div>
    </div>
  );
}

export function AdminShopProductsView({
  id,
  shopName,
  shopType,
  canDelete,
}: {
  id: number;
  shopName: string;
  shopType: string;
  canDelete: boolean;
}) {
  const w = t();
  const kinds = useKinds();
  const [q, setQ] = useState("");
  const query = useDebounced(q.trim());
  const list = useLoad(
    () =>
      api<{ products: ManageProductRow[] }>(
        `/admin/shops/${id}/products${query ? `?q=${encodeURIComponent(query)}` : ""}`,
      ),
    [id, query],
  );
  const [picked, setPicked] = useState<ManageProductRow | null>(null);
  // Deleted here: off the list at once, before it reloads.
  const [gone, setGone] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;
  const stocked = kindFor(shopType, kinds)?.mode !== "ask";

  const remove = async (p: ManageProductRow) => {
    setBusy(true);
    setError("");
    haptic("medium");
    try {
      await api(`/admin/shops/${id}/products/${p.publicId}/delete`, { body: { note: note.trim() } });
      hapticNotify("success");
      setPicked(null);
      setGone((g) => [...g, p.publicId]);
      setNote("");
      setToast(w.productDeletedByUs);
      list.reload();
    } catch (err) {
      hapticNotify("error");
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app" style={{ paddingBottom: picked ? 260 : 40 }}>
      <PageTitle text={w.productsOf(shopName)} />
      <label className="search">
        <Icon name="search" size={18} />
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPicked(null);
          }}
          placeholder={w.searchProductsHint}
          enterKeyHint="search"
          maxLength={60}
        />
      </label>
      {error && <Notice text={error} error />}
      {!list.data ? (
        <Loading />
      ) : list.data.products.every((p) => gone.includes(p.publicId)) ? (
        <p className="empty">{w.noProductsHere}</p>
      ) : (
        <div className="g">
          {list.data.products
            .filter((p) => !gone.includes(p.publicId))
            .map((p) => (
              <button
                key={p.publicId}
                className="ci"
                style={{ width: "100%", textAlign: "left" }}
                aria-pressed={picked?.publicId === p.publicId}
                disabled={!canDelete || busy}
                onClick={() => {
                  setPicked(picked?.publicId === p.publicId ? null : p);
                  setNote("");
                  setError("");
                }}
              >
                <div className="ph" style={{ display: "grid", placeItems: "center" }}>
                  <ProductArt src={p.photo} type={shopType} size={26} />
                </div>
                <div className="m">
                  <div className="n">{p.name}</div>
                  <div className="v">
                    {p.priceFrom === null
                      ? "—"
                      : p.priceFrom === p.priceTo
                        ? etb(p.priceFrom)
                        : `${w.from} ${etb(p.priceFrom)}`}
                    {stocked && p.status === "active" ? ` · ${w.nInStock(p.available)}` : ""}
                  </div>
                </div>
                {p.status !== "active" && <span className="cp">{w.productStatus[p.status]}</span>}
                {canDelete && (
                  <span className="red-text" style={{ flex: "none", fontSize: 15 }}>
                    {picked?.publicId === p.publicId ? w.cancel : w.deleteShort}
                  </span>
                )}
              </button>
            ))}
        </div>
      )}
      {picked && (
        <div className="bar col">
          <p style={{ fontSize: 14.5, color: "var(--ink)", textAlign: "left" }}>
            {w.deleteProductLead(picked.name)}
          </p>
          <textarea
            className="reason"
            rows={2}
            value={note}
            maxLength={300}
            aria-label={w.reasonForOwner}
            placeholder={w.reasonForOwner}
            onChange={(e) => setNote(e.target.value)}
          />
          <NeedLetters text={note} min={5} />
          <div className="pair">
            <button className="pill grey" disabled={busy} onClick={() => setPicked(null)}>
              {w.cancel}
            </button>
            <button
              className="pill red"
              disabled={busy || letters(note) < 5}
              onClick={() => void remove(picked)}
            >
              {busy ? w.loading : w.deleteProduct}
            </button>
          </div>
        </div>
      )}
      {toast && <Toast text={toast} onDone={() => setToast(null)} />}
    </div>
  );
}

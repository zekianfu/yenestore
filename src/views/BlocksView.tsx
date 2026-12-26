import { useState } from "react";
import { localPhone } from "../lib/admin";
import { api, type ShopBlock } from "../lib/api";
import { t } from "../lib/i18n";
import { stepTime, useLoad } from "../lib/load";
import { hapticNotify } from "../lib/telegram";
import { Failed, Loading, Notice, PageTitle } from "./common";

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Buyers this shop has blocked: by itself after 3 refused orders, or by the owner or a manager
 * from an order. Removing a block lets that buyer order here again.
 */
export function BlocksView({ code }: { code: string }) {
  const w = t();
  const list = useLoad(() => api<{ blocks: ShopBlock[] }>(`/manage/${code}/blocks`), [code]);
  // The block the person is being asked about, then the one being removed.
  const [asking, setAsking] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;
  if (!list.data) return <Loading />;
  const { blocks } = list.data;

  const remove = async (id: number) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      list.setData(await api<{ blocks: ShopBlock[] }>(`/manage/${code}/blocks/${id}`, { method: "DELETE" }));
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
      list.reload();
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };

  return (
    <div className="app">
      <PageTitle text={w.blockedBuyers} />
      {error && <Notice text={error} error />}
      {blocks.length === 0 ? (
        <div className="empty">{w.noBlockedBuyers}</div>
      ) : (
        <div className="g">
          {blocks.map((b) => (
            <div className="it tall" key={b.id}>
              <span>
                {b.name ?? w.buyer}
                {b.phone && <small className="sub">{localPhone(b.phone)}</small>}
                <small className="sub">
                  {b.reason === "refusals" ? w.blockedAfterRefusals(b.refused) : w.blockedByShop} ·{" "}
                  {stepTime(b.createdAt)}
                </small>
                {asking === b.id && (
                  <small className="sub" style={{ marginTop: 8 }}>
                    {w.unblockAsk}{" "}
                    <button className="linkb" disabled={busy} onClick={() => void remove(b.id)}>
                      {busy ? w.loading : w.unblockYes}
                    </button>{" "}
                    <button className="linkb grey" disabled={busy} onClick={() => setAsking(null)}>
                      {w.cancel}
                    </button>
                  </small>
                )}
              </span>
              {asking !== b.id && (
                <button className="linkb" onClick={() => setAsking(b.id)}>
                  {w.remove}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <p className="gl">{w.blocksNote}</p>
    </div>
  );
}

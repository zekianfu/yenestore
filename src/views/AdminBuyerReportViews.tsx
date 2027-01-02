import { useState } from "react";
import type { Nav } from "../App";
import { api, type BuyerReport, type Me } from "../lib/api";
import { t } from "../lib/i18n";
import { stepTime, useLoad } from "../lib/load";
import { haptic, hapticNotify } from "../lib/telegram";
import { Chev, Failed, Loading, Notice, PageTitle, NeedLetters } from "./common";
import { letters } from "../lib/letters";
import { ts } from "../lib/i18n-sell";

type Page = { reports: BuyerReport[]; next: number | null };
/** What was reported: an item, something a person sells, a conversation, or a whole shop. */
const about = (r: BuyerReport) =>
  r.product?.name ?? r.thing?.name ?? (r.talk ? ts().aboutTalk : t().wholeShop);
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Staff: what buyers reported, open first. Any staff member may look and close. */
export function AdminBuyerReportsView({ nav }: { nav: Nav }) {
  const w = t();
  const [tab, setTab] = useState<"open" | "closed">("open");
  const list = useLoad(() => api<Page>(`/admin/buyer-reports?status=${tab}`), [tab]);
  const [more, setMore] = useState<{ tab: string; rows: BuyerReport[]; next: number | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const extra = more?.tab === tab ? more : null;
  const rows = [...(list.data?.reports ?? []), ...(extra?.rows ?? [])];
  const next = extra ? extra.next : (list.data?.next ?? null);

  const loadMore = async () => {
    if (next === null || loadingMore) return;
    setLoadingMore(true);
    const forTab = tab;
    try {
      const page = await api<Page>(`/admin/buyer-reports?status=${forTab}&after=${next}`);
      // A page that arrives after switching tabs belongs to the other tab: drop it.
      setMore((m) =>
        m && m.tab === forTab
          ? { ...m, rows: [...m.rows, ...page.reports], next: page.next }
          : { tab: forTab, rows: page.reports, next: page.next },
      );
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="app wide">
      <PageTitle text={w.buyerReports} />
      <div className="seg">
        {(["open", "closed"] as const).map((f) => (
          <button
            key={f}
            className={tab === f ? "s" : ""}
            onClick={() => {
              haptic();
              setTab(f);
            }}
          >
            {w.reportTabs[f]}
          </button>
        ))}
      </div>
      {list.error && !list.data ? (
        <Failed text={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading />
      ) : rows.length === 0 ? (
        <div className="empty">{w.noBuyerReports}</div>
      ) : (
        <>
          <div className="g">
            {rows.map((r) => (
              <button
                key={r.id}
                className="it tall"
                onClick={() => nav.go({ name: "adminBuyerReport", id: r.id })}
              >
                <span>
                  {about(r)}
                  <small className="sub">
                    {r.shop?.name ?? (r.thing ? ts().aboutThing : ts().conversation)} ·{" "}
                    {w.reportReason[r.reason]}
                  </small>
                  <small className="sub">
                    {w.reportFrom(r.reporter, stepTime(r.createdAt))}
                    {r.status === "open" && r.openOnSame > 1 ? ` · ${w.reportOnSame(r.openOnSame)}` : ""}
                  </small>
                </span>
                <Chev />
              </button>
            ))}
          </div>
          {next !== null && (
            <div style={{ padding: "0 16px 18px" }}>
              <button className="pill grey" disabled={loadingMore} onClick={() => void loadMore()}>
                {loadingMore ? w.loading : w.showMore}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** One report: what was reported and why, then Close, Hide this item, or the shop's page. */
export function AdminBuyerReportView({ id, me, nav }: { id: number; me: Me; nav: Nav }) {
  const w = t();
  const r = useLoad(() => api<BuyerReport>(`/admin/buyer-reports/${id}`), [id]);
  const [doing, setDoing] = useState<"close" | "hide" | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (r.error && !r.data) return <Failed text={r.error} retry={r.reload} />;
  if (!r.data) return <Loading />;
  const x = r.data;
  const moderator = me.platformRole === "super_admin" || me.platformRole === "support";

  const run = async (path: string, body: Record<string, string>) => {
    setBusy(true);
    setError(null);
    try {
      r.setData(await api<BuyerReport>(path, { method: "POST", body }));
      hapticNotify("success");
      setDoing(null);
      setText("");
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const allow = async () => {
    if (!x.product) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/products/${x.product.id}/allow`, { method: "POST", body: {} });
      hapticNotify("success");
      r.reload();
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app wide">
      <PageTitle text={about(x)} />
      <div className="g nt">
        {x.shop && (
          <div className="it kv">
            <span>{w.shopWord}</span>
            <em>{x.shop.name}</em>
          </div>
        )}
        <div className="it kv">
          <span>{w.reportWhat}</span>
          <em>{w.reportReason[x.reason]}</em>
        </div>
        <div className="it kv">
          <span>{w.reportFrom(x.reporter, stepTime(x.createdAt))}</span>
        </div>
        {x.status === "open" && x.openOnSame > 1 && (
          <div className="it kv">
            <span>{w.reportOnSame(x.openOnSame)}</span>
          </div>
        )}
      </div>
      {x.note && (
        <>
          <div className="gl">{w.reportNoteLabel}</div>
          <p className="lead" style={{ overflowWrap: "anywhere" }}>
            {x.note}
          </p>
        </>
      )}
      {x.thread && (
        <>
          <div className="gl">{[ts().conversation, x.thread.name].join(" · ")}</div>
          <div className="qs-talk">
            {x.thread.messages.map((m) => (
              <div key={m.id} className={`qs-msg${m.side === "seller" ? " mine" : ""}`}>
                <p>{m.body}</p>
                <small>{[m.name, stepTime(m.at)].join(" · ")}</small>
              </div>
            ))}
          </div>
        </>
      )}
      {x.status === "closed" && (
        <>
          <div className="gl">{w.outcomeLabel}</div>
          <p className="lead" style={{ overflowWrap: "anywhere" }}>
            {x.outcome}
          </p>
        </>
      )}
      {x.product?.deletedByShop && <Notice text={w.deletedByShopNote} />}
      {x.product?.hiddenByStaff && <Notice text={w.hiddenByYeneStoreNote(x.product.hiddenReason)} />}
      <div className="g">
        {x.shop && (
          <button className="it" onClick={() => nav.go({ name: "adminShop", id: x.shop!.id })}>
            <span>{w.openShopPage}</span>
            <Chev />
          </button>
        )}
        {x.thing && (
          <button className="it" onClick={() => nav.go({ name: "adminThing", id: x.thing!.id })}>
            <span>{x.thing.name}</span>
            <Chev />
          </button>
        )}
        {moderator && x.product?.hiddenByStaff && !x.product.deletedByShop && (
          <button className="it" disabled={busy} onClick={() => void allow()}>
            <span>{w.letShopShow}</span>
            <Chev />
          </button>
        )}
      </div>
      {error && <Notice text={error} error />}

      {x.status === "open" && (
        <div className="bar col">
          {doing ? (
            <>
              <p style={{ fontSize: 14.5, color: "var(--ink)", textAlign: "left" }}>
                {doing === "close" ? w.closeReportLead : w.hideItemLead}
              </p>
              <textarea
                className="reason"
                rows={2}
                maxLength={300}
                value={text}
                placeholder={doing === "close" ? w.outcomePlaceholder : w.reasonForShop}
                onChange={(e) => setText(e.target.value)}
              />
              <NeedLetters text={text} min={doing === "hide" ? 5 : 3} />
              <div className="pair">
                <button className="pill grey" disabled={busy} onClick={() => setDoing(null)}>
                  {w.cancel}
                </button>
                <button
                  className={`pill ${doing === "hide" ? "red" : "blue"}`}
                  disabled={busy || letters(text) < (doing === "hide" ? 5 : 3)}
                  onClick={() =>
                    void (doing === "close"
                      ? run(`/admin/buyer-reports/${id}/close`, { outcome: text.trim() })
                      : run(`/admin/buyer-reports/${id}/hide-item`, { reason: text.trim() }))
                  }
                >
                  {busy ? w.loading : doing === "close" ? w.closeReport : w.hideThisItem}
                </button>
              </div>
            </>
          ) : (
            <div className="pair">
              <button className="pill grey" onClick={() => setDoing("close")}>
                {w.closeReport}
              </button>
              {moderator && x.product && !x.product.hiddenByStaff && !x.product.deletedByShop && (
                <button className="pill red" onClick={() => setDoing("hide")}>
                  {w.hideThisItem}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

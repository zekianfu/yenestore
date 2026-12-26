import { useState } from "react";
import { api, type Me, type StuckWork } from "../lib/api";
import { t } from "../lib/i18n";
import { stepTime, useLoad } from "../lib/load";
import { haptic, hapticNotify } from "../lib/telegram";
import { Failed, Loading, Notice, PageTitle } from "./common";

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Staff: bot messages and timed jobs that gave up in the last 7 days. Every staff role can look;
 * only a super admin can try one again.
 */
export function AdminStuckView({ me }: { me: Me }) {
  const w = t();
  const list = useLoad(() => api<StuckWork>("/admin/stuck"), []);
  const [tab, setTab] = useState<"messages" | "jobs">("messages");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const boss = me.platformRole === "super_admin";

  const retry = async (kind: "messages" | "jobs", id: number) => {
    const key = `${kind}:${id}`;
    if (busy) return;
    setBusy(key);
    setError(null);
    try {
      await api(`/admin/stuck/${kind}/${id}/retry`, { method: "POST" });
      hapticNotify("success");
      list.reload();
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;
  if (!list.data) return <Loading />;
  const x = list.data;
  const rows =
    tab === "messages"
      ? x.messages.map((m) => ({
          id: m.id,
          title: w.stuckKind[m.kind] ?? (m.about || m.method),
          order: m.order,
          tries: m.attempts,
          error: m.error,
          at: m.createdAt,
        }))
      : x.jobs.map((j) => ({
          id: j.id,
          title: w.stuckJob[j.kind] ?? j.kind,
          order: j.order,
          tries: j.attempts,
          error: j.error,
          at: j.createdAt,
        }));
  const total = tab === "messages" ? x.messageCount : x.jobCount;

  return (
    <div className="app wide">
      <PageTitle text={w.stuckTitle} />
      <div className="seg">
        {(["messages", "jobs"] as const).map((f) => (
          <button
            key={f}
            className={tab === f ? "s" : ""}
            onClick={() => {
              haptic();
              setTab(f);
              setError(null);
            }}
          >
            {f === "messages" ? w.stuckMessages(x.messageCount) : w.stuckJobs(x.jobCount)}
          </button>
        ))}
      </div>
      <p className="foot">{w.stuckNote(x.days)}</p>
      {error && <Notice text={error} />}
      {rows.length === 0 ? (
        <div className="empty">{w.noneStuck(x.days)}</div>
      ) : (
        <div className="g">
          {rows.map((r) => (
            <div key={r.id} className="it tall">
              <span>
                {r.title}
                {r.order && <small className="sub">{w.stuckOrder(r.order.number, r.order.shop)}</small>}
                <small className="sub">
                  {stepTime(r.at)} · {w.stuckTries(r.tries)}
                </small>
                {r.error && <small className="sub">{r.error}</small>}
              </span>
              {boss && (
                <button className="lnk" disabled={busy !== null} onClick={() => void retry(tab, r.id)}>
                  {busy === `${tab}:${r.id}` ? w.loading : w.tryAgain}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {total > rows.length && <p className="foot">{w.stuckMore(rows.length, total)}</p>}
    </div>
  );
}

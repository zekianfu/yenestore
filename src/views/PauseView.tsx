import { useState } from "react";
import { api, type Me, type PauseState } from "../lib/api";
import { t } from "../lib/i18n";
import { useLoad } from "../lib/load";
import { dayOf, pauseRange, untilFor } from "../lib/pause";
import { dayLabel } from "../lib/report-dates";
import { hapticNotify } from "../lib/telegram";
import type { Nav } from "../App";
import { Failed, Loading, Notice, PageTitle } from "./common";

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * The owner's own pause (holiday, closed for a few days). Buyers see "Closed until …" and can't
 * order. A pause or closure by Yene Store is only explained here; it can't be lifted from this page.
 */
export function PauseView({
  code,
  me,
  nav,
  onChanged,
}: {
  code: string;
  me: Me;
  nav: Nav;
  onChanged: (status: PauseState["status"]) => void;
}) {
  const w = t();
  const state = useLoad(() => api<PauseState>(`/manage/${code}/pause`), [code]);
  const isOwner = me.shops.find((s) => s.code === code)?.role === "owner";
  // null until the owner touches the date: then the saved date (or none) shows.
  const [day, setDay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (state.error && !state.data) return <Failed text={state.error} retry={state.reload} />;
  if (!state.data) return <Loading />;
  const s = state.data;
  const saved = s.until ? dayOf(s.until) : "";
  const chosen = day ?? saved;
  const { min, max } = pauseRange();
  const paused = s.status === "paused" && s.by === "owner";

  const send = async (path: "pause" | "resume") => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await api<PauseState>(`/manage/${code}/${path}`, {
        method: "POST",
        ...(path === "pause" ? { body: { until: untilFor(chosen) } } : {}),
      });
      state.setData(next);
      setDay(null);
      onChanged(next.status);
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  // Not the owner's to change: in setup, or paused or closed by Yene Store or for the plan.
  if (!s.canPause) {
    return (
      <div className="app">
        <PageTitle text={w.pauseShop} />
        <Notice
          text={
            s.status === "setup"
              ? w.pauseNotOpen
              : s.by === "billing"
                ? w.pausedByBilling
                : w.pausedByPlatform
          }
        />
        {s.by === "billing" && isOwner && (
          <div className="bar col">
            <button className="pill blue" onClick={() => nav.go({ name: "manageBilling", code })}>
              {w.planAndPayments}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="app" style={{ paddingBottom: 150 }}>
      <PageTitle text={w.pauseShop} />
      {error && <Notice text={error} error />}
      {paused ? (
        <div className="g">
          <div className="it tall">
            <span>
              {w.pausedTitle}
              <small className="sub">{s.until ? w.pausedUntilSay(dayLabel(saved)) : w.pausedNoDate}</small>
            </span>
          </div>
        </div>
      ) : (
        <p className="gl" style={{ marginTop: 4 }}>
          {w.pauseIntro}
        </p>
      )}
      {isOwner ? (
        <>
          <div className="g">
            <div className="it">
              <label htmlFor="pause-until">{w.pauseUntilLabel}</label>
              <input
                id="pause-until"
                type="date"
                min={min}
                max={max}
                value={chosen}
                onChange={(e) => setDay(e.target.value)}
              />
            </div>
          </div>
          <p className="gl" style={{ marginTop: -10 }}>
            {w.pauseUntilHint}{" "}
            {chosen && (
              <button className="linkb" onClick={() => setDay("")}>
                {w.pauseNoDate}
              </button>
            )}
          </p>
          <div className="bar col">
            {paused ? (
              <>
                <button className="pill blue" disabled={busy} onClick={() => void send("resume")}>
                  {busy ? w.loading : w.openShopNow}
                </button>
                {chosen !== saved && (
                  <button className="pill grey" disabled={busy} onClick={() => void send("pause")}>
                    {w.pauseSaveDate}
                  </button>
                )}
              </>
            ) : (
              <button className="pill blue" disabled={busy} onClick={() => void send("pause")}>
                {busy ? w.loading : w.pauseNow}
              </button>
            )}
          </div>
        </>
      ) : (
        <p className="gl">{w.pauseOwnerOnly}</p>
      )}
    </div>
  );
}

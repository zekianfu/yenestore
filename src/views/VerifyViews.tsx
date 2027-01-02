import { useState } from "react";
import type { Nav } from "../App";
import {
  api,
  type AdminShop,
  type OwnerVerify,
  type VerifyRequest,
  type VerifyRequestRow,
  type VerifyRule,
  type VerifyRules,
} from "../lib/api";
import { dateLocale, t } from "../lib/i18n";
import { initials } from "../lib/initials";
import { useLoad } from "../lib/load";
import { haptic, hapticNotify } from "../lib/telegram";
import { Chev, Failed, Loading, Notice, PageTitle, NeedLetters } from "./common";
import { letters } from "../lib/letters";

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));
const day = (iso: string) =>
  new Date(iso).toLocaleDateString(dateLocale(), {
    timeZone: "Africa/Addis_Ababa",
    day: "numeric",
    month: "short",
  });

/** The blue seal: Yene Store's verified badge. Always Yene Store blue, whatever the shop's colour. */
export function Seal({ size = 16 }: { size?: number }) {
  const w = t();
  return (
    <svg
      className="seal"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label={w.verifiedWord}
    >
      <path
        fill="#2A78C0"
        d="M12 1.5l2.6 2 3.2-.4 1.2 3 3 1.2-.4 3.2 2 2.6-2 2.6.4 3.2-3 1.2-1.2 3-3.2-.4-2.6 2-2.6-2-3.2.4-1.2-3-3-1.2.4-3.2-2-2.6 2-2.6-.4-3.2 3-1.2 1.2-3 3.2.4z"
      />
      <path
        d="M7.6 12.3l3 3 5.8-6"
        fill="none"
        stroke="#fff"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Screen V1: what the seal means, opened by tapping it beside a shop's name. */
export function SealSheet({ onClose }: { onClose: () => void }) {
  const w = t();
  const rules = useLoad(() => api<VerifyRules>("/verify-rules"), []);
  const r = rules.data;
  const rows: [string, string | null][] = r
    ? [
        [w.sealRuleDays(r.days), null],
        [w.sealRuleOrders(r.delivered, r.buyers), null],
        [w.sealRuleRating((r.ratingTenths / 10).toFixed(1)), w.sealRuleRatingSub(r.reviews)],
        [w.sealRuleReliable, null],
        [w.sealRuleLicence, w.sealRuleLicenceSub],
      ]
    : [];
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div
        className="sheet follow-sheet seal-sheet"
        role="dialog"
        aria-label={w.verifiedByYeneStore}
        onClick={(e) => e.stopPropagation()}
      >
        <i className="grab" />
        <div className="seal-hero">
          <Seal size={54} />
          <h3>{w.verifiedByYeneStore}</h3>
          <p>{w.sealSheetLead}</p>
        </div>
        {!r ? (
          rules.error ? null : (
            <Loading />
          )
        ) : (
          <div className="g">
            {rows.map(([text, sub]) => (
              <div key={text} className="vr">
                <i className="ic ok">✓</i>
                <span>
                  {text}
                  {sub && <small>{sub}</small>}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** One rule with the shop's number: green tick when met, grey circle and a bar when not. */
export function RuleRow({ r }: { r: VerifyRule }) {
  const w = t();
  const v = r.value ?? 0;
  const target = r.target ?? 0;
  let sub: string | null = null;
  let pct: number | null = null;
  switch (r.key) {
    case "days":
      sub = r.met ? w.daysN(v) : w.daysOfDays(v, target);
      pct = r.met ? null : (v / Math.max(target, 1)) * 100;
      break;
    case "delivered":
    case "buyers":
      sub = w.nOfM(v, target);
      pct = r.met ? null : (v / Math.max(target, 1)) * 100;
      break;
    case "rating":
      sub = w.ratingFromReviews(r.value, r.count ?? 0);
      pct = r.met ? null : ((r.count ?? 0) / Math.max(r.needCount ?? 1, 1)) * 100;
      break;
    case "cancels":
      sub = w.pctOfOrders(v);
      break;
    case "disputes":
      sub = w.disputesSub(v, target);
      break;
    case "licence":
      sub = r.proof === "licence" ? w.licenceChecked : r.proof === "id" ? w.licenceIdOnly : w.licenceMissing;
      break;
    case "pause":
      break;
  }
  const title = w.ruleTitle[r.key](r);
  return (
    <div className="vr">
      <i className={`ic ${r.met ? "ok" : r.key === "licence" && r.proof === "id" ? "bad" : "no"}`}>
        {r.met ? "✓" : r.key === "licence" && r.proof === "id" ? "!" : ""}
      </i>
      <span>
        {title}
        {sub && <small>{sub}</small>}
        {pct !== null && (
          <b className="meter">
            <i style={{ width: `${Math.min(100, Math.max(4, pct))}%` }} />
          </b>
        )}
      </span>
    </div>
  );
}

/** Screens V3–V4: the owner's Shop tab → Verified badge. */
export function OwnerVerifyView({ code }: { code: string }) {
  const w = t();
  const v = useLoad(() => api<OwnerVerify>(`/manage/${encodeURIComponent(code)}/verify`), [code]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (v.error && !v.data) return <Failed text={v.error} retry={v.reload} />;
  if (!v.data) return <Loading />;
  const d = v.data;
  const total = d.progress.rules.length;
  const idOnly = d.progress.rules.some((r) => r.key === "licence" && r.proof === "id");

  const apply = async () => {
    setBusy(true);
    setError(null);
    haptic("medium");
    try {
      v.setData(
        await api<OwnerVerify>(`/manage/${encodeURIComponent(code)}/verify`, { method: "POST", body: {} }),
      );
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const showApply = !d.verifiedAt && !d.pending;
  return (
    <div className="app" style={{ paddingBottom: showApply ? 120 : 40 }}>
      <PageTitle text={w.verifiedBadge} />
      <div className="seal-hero">
        <Seal size={44} />
        {d.verifiedAt ? (
          <>
            <h3>{w.verifiedSince(day(d.verifiedAt))}</h3>
            <p>{w.verifiedLead}</p>
          </>
        ) : d.pending ? (
          <>
            <h3>{w.waitingForYeneStore}</h3>
            <p>{w.appliedOn(day(d.pending.at))}</p>
          </>
        ) : (
          <p>{w.verifyLead}</p>
        )}
      </div>
      {!d.on && <Notice text={w.badgePaused} />}
      {d.verifiedAt && d.keepBy && <Notice text={w.keepByWarn(day(d.keepBy))} error />}
      {d.declined && <Notice text={w.declinedNote(d.declined.note, day(d.declined.againAt))} />}
      <div className="gl">{w.verifyDone(d.progress.done, total)}</div>
      <div className="g">
        {d.progress.rules.map((r) => (
          <RuleRow key={r.key} r={r} />
        ))}
      </div>
      <p className="foot">{w.verifyNote}</p>
      {idOnly && <p className="foot">{w.idCantVerify}</p>}
      {error && <Notice text={error} error />}
      {showApply && (
        <div className="bar col">
          {!d.isOwner ? (
            <p className="bar-note">{w.onlyOwnerApplies}</p>
          ) : d.shopStatus !== "open" ? (
            <p className="bar-note">{w.openShopToApply}</p>
          ) : null}
          <button className="pill blue" disabled={busy || !d.canApply} onClick={() => void apply()}>
            {busy ? w.loading : w.applyForBadge}
          </button>
        </div>
      )}
    </div>
  );
}

function ShopDot({
  s,
  size = 40,
}: {
  s: { name: string; accentColor: string; logoUrl: string | null };
  size?: number;
}) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.38) };
  return s.logoUrl ? (
    <img className="lg pic" src={s.logoUrl} alt="" style={style} />
  ) : (
    <div
      className="lg"
      style={{ ...style, background: `linear-gradient(${s.accentColor}cc, ${s.accentColor})` }}
    >
      {initials(s.name)}
    </div>
  );
}

/** Staff: badge requests, oldest waiting first. */
export function AdminVerifyListView({ nav }: { nav: Nav }) {
  const w = t();
  const [tab, setTab] = useState<"pending" | "approved" | "declined">("pending");
  const list = useLoad(() => api<{ requests: VerifyRequestRow[] }>(`/admin/verify?tab=${tab}`), [tab]);
  return (
    <div className="app wide">
      <PageTitle text={w.badgeRequests} />
      <div className="seg">
        {(["pending", "approved", "declined"] as const).map((f) => (
          <button
            key={f}
            className={tab === f ? "s" : ""}
            onClick={() => {
              haptic();
              setTab(f);
            }}
          >
            {w.badgeTabs[f]}
          </button>
        ))}
      </div>
      {list.error && !list.data ? (
        <Failed text={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading />
      ) : list.data.requests.length === 0 ? (
        <div className="empty">{w.noBadgeRequests}</div>
      ) : (
        <div className="g">
          {list.data.requests.map((r) => (
            <button key={r.id} className="sl" onClick={() => nav.go({ name: "adminVerify", id: r.id })}>
              <ShopDot s={r} />
              <div className="m">
                <div className="n">{r.name}</div>
                <div className="v">
                  {r.decidedAt ? w.decidedOn(day(r.decidedAt)) : w.appliedBy(day(r.createdAt), null)}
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

/** Staff: one request (screen V5). The shop's numbers now, its licence photo, reports; approve or decline. */
export function AdminVerifyView({ id, nav }: { id: number; nav: Nav }) {
  const w = t();
  const r = useLoad(() => api<VerifyRequest>(`/admin/verify/${id}`), [id]);
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (r.error && !r.data) return <Failed text={r.error} retry={r.reload} />;
  if (!r.data) return <Loading />;
  const x = r.data;
  const missing = x.now.rules.length - x.now.done;

  const run = async (path: string, body: Record<string, string>) => {
    setBusy(true);
    setError(null);
    try {
      r.setData(await api<VerifyRequest>(path, { method: "POST", body }));
      hapticNotify("success");
      setDeclining(false);
      setNote("");
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app wide" style={{ paddingBottom: x.status === "pending" ? 190 : 40 }}>
      <PageTitle text={w.badgeRequests} />
      <div className="g nt">
        <button className="sl" onClick={() => nav.go({ name: "adminShop", id: x.shop.id })}>
          <ShopDot s={x.shop} />
          <div className="m">
            <div className="n">{x.shop.name}</div>
            <div className="v">{w.appliedBy(day(x.createdAt), x.owner)}</div>
          </div>
          <Chev />
        </button>
      </div>
      <div className="gl">{missing === 0 ? w.allRulesMet : w.rulesMissing(missing)}</div>
      <div className="g">
        {x.now.rules.map((q) => (
          <RuleRow key={q.key} r={q} />
        ))}
      </div>
      <div className="g">
        <div className="it kv">
          <span>{w.buyerReports90}</span>
          <em>{x.reports90}</em>
        </div>
      </div>
      {x.licenceRequestId !== null && (
        <>
          <div className="gl">{w.tradeLicence}</div>
          <div className="g">
            <button
              className="it"
              onClick={() =>
                nav.go({
                  name: "adminPaper",
                  id: x.licenceRequestId!,
                  kind: "licence",
                  title: w.tradeLicence,
                })
              }
            >
              <span>{w.openLicencePhoto}</span>
              <Chev />
            </button>
          </div>
        </>
      )}
      {x.status !== "pending" && (
        <Notice
          text={`${w.badgeTabs[x.status]} · ${w.decidedOn(day(x.decidedAt ?? x.createdAt))}${x.decisionNote ? ` · ${x.decisionNote}` : ""}`}
        />
      )}
      {error && <Notice text={error} error />}
      {x.status === "pending" && (
        <div className="bar col">
          {declining ? (
            <>
              <p style={{ fontSize: 14.5, color: "var(--ink)", textAlign: "left" }}>{w.declineBadgeLead}</p>
              <textarea
                className="reason"
                rows={2}
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <NeedLetters text={note} min={5} />
              <div className="pair">
                <button className="pill grey" disabled={busy} onClick={() => setDeclining(false)}>
                  {w.cancel}
                </button>
                <button
                  className="pill red"
                  disabled={busy || letters(note) < 5}
                  onClick={() => void run(`/admin/verify/${id}/decline`, { note: note.trim() })}
                >
                  {busy ? w.loading : w.decline}
                </button>
              </div>
            </>
          ) : (
            <div className="pair">
              <button className="pill grey red-text" disabled={busy} onClick={() => setDeclining(true)}>
                {w.decline}
              </button>
              <button
                className="pill blue"
                disabled={busy || missing > 0}
                onClick={() => void run(`/admin/verify/${id}/approve`, {})}
              >
                {busy ? w.loading : w.approve}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const RULE_KEYS: (keyof VerifyRules)[] = [
  "days",
  "delivered",
  "buyers",
  "ratingTenths",
  "reviews",
  "cancelPct",
  "disputes",
];

/** Super admin: the badge's numbers (screen V6). */
export function AdminVerifyRulesView({ nav }: { nav: Nav }) {
  const w = t();
  const rules = useLoad(() => api<VerifyRules>("/admin/verify-rules"), []);
  const [edit, setEdit] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  if (rules.error && !rules.data) return <Failed text={rules.error} retry={rules.reload} />;
  if (!rules.data) return <Loading />;
  const r = rules.data;
  const shown = (k: keyof VerifyRules) => (k === "ratingTenths" ? (r[k] / 10).toFixed(1) : String(r[k]));
  const values = edit ?? Object.fromEntries(RULE_KEYS.map((k) => [k, shown(k)]));

  const save = async () => {
    const patch: Record<string, number> = {};
    for (const k of RULE_KEYS) {
      const n = Number(values[k]!.replace(",", "."));
      if (!Number.isFinite(n)) {
        setError(w.ruleSetting[k]!);
        return;
      }
      patch[k] = k === "ratingTenths" ? Math.round(n * 10) : Math.round(n);
    }
    setBusy(true);
    setError(null);
    try {
      rules.setData(await api<VerifyRules>("/admin/verify-rules", { method: "PUT", body: patch }));
      setEdit(null);
      setSaved(true);
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      <PageTitle text={w.verifiedBadge} />
      <div className="g nt">
        <button className="it tall" onClick={() => nav.go({ name: "adminSwitches" })}>
          <span>
            {w.openSwitches}
            <small className="sub">{w.verifySwitchNote}</small>
          </span>
          <Chev />
        </button>
      </div>
      <div className="gl">{w.toApplyNeeds}</div>
      <div className="g">
        {RULE_KEYS.map((k) => (
          <label key={k} className="it kv">
            <span>{w.ruleSetting[k]}</span>
            <input
              className="num-in"
              inputMode="decimal"
              value={values[k]}
              onChange={(e) => {
                setSaved(false);
                setEdit({ ...values, [k]: e.target.value });
              }}
            />
          </label>
        ))}
      </div>
      <p className="foot">{w.verifyRulesNote}</p>
      {error && <Notice text={error} error />}
      <div className="bar">
        <button className="pill blue" disabled={busy || !edit} onClick={() => void save()}>
          {busy ? w.loading : saved ? w.saved : w.save}
        </button>
      </div>
    </div>
  );
}

/** Admin shop page: the badge, with Remove (reviewers and super admins), reason required. */
export function AdminShopBadgeCard({ s, onChanged }: { s: AdminShop; onChanged: (next: AdminShop) => void }) {
  const w = t();
  const [removing, setRemoving] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      onChanged(
        await api<AdminShop>(`/admin/shops/${s.id}/badge/remove`, {
          method: "POST",
          body: { note: note.trim() },
        }),
      );
      hapticNotify("success");
      setRemoving(false);
      setNote("");
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="gl">{w.verifiedBadge}</div>
      <div className="g">
        <div className="it kv">
          <span className="seal-line">
            {s.verifiedAt && <Seal size={16} />}
            {s.verifiedAt ? w.verifiedSince(day(s.verifiedAt)) : w.notVerified}
          </span>
        </div>
        {s.verifiedAt && s.verifyWarnedAt && (
          <div className="it kv">
            <span>{w.warnedOn(day(s.verifyWarnedAt))}</span>
          </div>
        )}
        {s.verifiedAt && s.canRemoveBadge && !removing && (
          <button className="it" onClick={() => setRemoving(true)}>
            <span className="red-text">{w.removeBadge}</span>
          </button>
        )}
      </div>
      {removing && (
        <div className="g pad">
          <p style={{ fontSize: 14.5, margin: "4px 0 8px" }}>{w.removeBadgeLead}</p>
          <textarea
            className="reason"
            rows={2}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <NeedLetters text={note} min={5} />
          <div className="pair" style={{ marginTop: 8 }}>
            <button className="pill grey" disabled={busy} onClick={() => setRemoving(false)}>
              {w.cancel}
            </button>
            <button className="pill red" disabled={busy || letters(note) < 5} onClick={() => void remove()}>
              {busy ? w.loading : w.removeBadge}
            </button>
          </div>
        </div>
      )}
      {error && <Notice text={error} error />}
    </>
  );
}

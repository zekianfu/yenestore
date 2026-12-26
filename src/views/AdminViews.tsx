import { useEffect, useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { api, apiBlob, type RequestList, type RequestTab, type ShopRequest } from "../lib/api";
import { t } from "../lib/i18n";
import { useLoad, useRefresh, when } from "../lib/load";
import { haptic, hapticNotify, openExternal, openTelegram } from "../lib/telegram";
import { localPhone, shortWhen } from "../lib/admin";
import { kindColour, kindName, useKinds } from "../lib/kinds";
import { etb } from "../lib/money";
import { Chev, Failed, Loading, Notice, PageTitle, NeedLetters } from "./common";
import { Toggle } from "./BillingViews";
import { letters } from "../lib/letters";
import { initials } from "../lib/initials";

/** Super admin (step 3b, plan section 4.2, picture 5): only Yene Store's reviewers get past the server. */

const where = (r: { area: string | null; city: string | null }) =>
  [r.city, r.area].filter(Boolean).join(", ");

export function AdminRequestsView({ nav }: { nav: Nav }) {
  const kinds = useKinds();
  const w = t();
  const [tab, setTab] = useState<RequestTab>("new");
  const list = useLoad(() => api<RequestList>(`/admin/requests?tab=${tab}`), [tab]);
  const { reload } = list;
  useRefresh(reload, 30_000);

  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;
  const c = list.data?.counts;
  return (
    <div className="app">
      <PageTitle text={w.shopRequests} />
      <div className="seg">
        {(["new", "asked", "approved", "declined"] as const).map((x) => (
          <button
            key={x}
            className={tab === x ? "s" : ""}
            onClick={() => {
              haptic();
              setTab(x);
            }}
          >
            {w.requestTab[x]}
            {x === "new" && c && c.new > 0 && <em>{c.new}</em>}
          </button>
        ))}
      </div>
      {!list.data ? (
        <Loading />
      ) : list.data.requests.length === 0 ? (
        <p className="empty">{w.noRequests}</p>
      ) : (
        <div className="g">
          {list.data.requests.map((r) => (
            <button key={r.id} className="or" onClick={() => nav.go({ name: "adminRequest", id: r.id })}>
              <div className="tile av" style={{ background: kindColour(r.shopType, kinds) }}>
                {initials(r.shopName)}
              </div>
              <div className="m">
                <b>{r.shopName}</b>
                <div className="v">
                  {[r.shopType ? kindName(r.shopType, kinds) : null, where(r)].filter(Boolean).join(" · ")}
                  {r.noLicence && (
                    <>
                      {" "}
                      <span className="cp wa">{w.noLicence}</span>
                    </>
                  )}
                </div>
              </div>
              <div className="rt">
                <small>{shortWhen(r.at)}</small>
              </div>
              <Chev />
            </button>
          ))}
        </div>
      )}
      {c && (
        <>
          <div className="gl">{w.thisMonth}</div>
          <div className="g nt">
            <div className="it kv">
              <span>{w.approved}</span>
              <em>{c.approvedMonth}</em>
            </div>
            <div className="it kv">
              <span>{w.declined}</span>
              <em>{c.declinedMonth}</em>
            </div>
            <div className="it kv">
              <span>{w.shopsOpen}</span>
              <em>{c.shopsOpen}</em>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

const STATUS_CHIP = { submitted: "ac", needs_info: "wa", approved: "ok", declined: "no" } as const;

export function AdminRequestView({ id, nav }: { id: number; nav: Nav }) {
  const kinds = useKinds();
  const w = t();
  const req = useLoad(() => api<ShopRequest>(`/admin/requests/${id}`), [id]);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  if (req.error && !req.data) return <Failed text={req.error} retry={req.reload} />;
  const r = req.data;
  if (!r) return <Loading />;
  const open = r.status === "submitted";
  const name = [r.applicant.firstName, r.applicant.lastName].filter(Boolean).join(" ");

  const approve = async () => {
    setBusy(true);
    setError("");
    haptic("medium");
    try {
      req.setData(await api<ShopRequest>(`/admin/requests/${id}/approve`, { body: {} }));
      hapticNotify("success");
      setConfirm(false);
      setDone(w.approvedTold(r.applicant.firstName));
    } catch (err) {
      hapticNotify("error");
      setError(err instanceof Error ? err.message : String(err));
      setConfirm(false);
      req.reload();
    } finally {
      setBusy(false);
    }
  };

  const check = (ok: boolean, text: string) => (
    <div className="it">
      <span style={ok ? undefined : { color: "var(--no-ink)" }}>{text}</span>
      <div className={ok ? "ck good" : "ck bad"}>
        <Icon name={ok ? "check" : "alert"} size={19} />
      </div>
    </div>
  );

  return (
    <div className="app" style={{ paddingBottom: open ? 150 : 40 }}>
      <div className="dt">
        <PageTitle text={r.shopName} />
        <div className="muted">
          <span className={`cp ${STATUS_CHIP[r.status]}`}>{w.requestStatus[r.status]}</span>{" "}
          {r.submittedAt && w.appliedAt(when(r.submittedAt))}
        </div>
      </div>
      {done && <Notice text={done} />}
      {error && <Notice text={error} error />}
      {r.status !== "submitted" && r.decidedAt && (
        <div className="g nt">
          <div className="it tall">
            <span>
              {w.decidedBy(w.requestStatus[r.status] ?? r.status, r.decidedBy ?? "—", when(r.decidedAt))}
              {r.decisionNote && <small className="sub">{r.decisionNote}</small>}
            </span>
          </div>
          {r.shop && (
            <div className="it kv">
              <span>{w.shopLinkLabel}</span>
              <em>
                startapp={r.shop.code} · {w.shopStatusWord[r.shop.status as "setup"] ?? r.shop.status}
              </em>
            </div>
          )}
        </div>
      )}

      <div className="gl">{w.business}</div>
      {/* Picture 5, screen 2: the label in grey on the left, the value right after it. */}
      <div className="g nt lvs">
        <div className="it kv">
          <span>{w.sells}</span>
          <em>{r.shopType ? kindName(r.shopType, kinds) : "—"}</em>
        </div>
        <div className="it kv">
          <span>{w.whereLabel}</span>
          <em>{where(r) || "—"}</em>
          {r.lat !== null && r.lng !== null && (
            <button
              className="lnk"
              style={{ padding: 0, flex: "none" }}
              onClick={() =>
                openExternal(`https://www.google.com/maps/search/?api=1&query=${r.lat},${r.lng}`)
              }
            >
              {w.openMap}
            </button>
          )}
        </div>
        <div className="it kv">
          <span>{w.ownerLabel}</span>
          <em>{name}</em>
          {r.applicant.phone && (
            <a className="callb" href={`tel:${r.applicant.phone}`} aria-label={w.call}>
              <Icon name="phone" size={16} />
            </a>
          )}
        </div>
        <div className="it kv">
          <span>{w.phone}</span>
          <em style={{ userSelect: "all" }}>{r.applicant.phone ? localPhone(r.applicant.phone) : "—"}</em>
        </div>
        {r.applicant.username && (
          <button className="it kv" onClick={() => openTelegram(`https://t.me/${r.applicant.username}`)}>
            <span>{w.telegramLabel}</span>
            <em className="lnk" style={{ padding: 0 }}>
              @{r.applicant.username}
            </em>
          </button>
        )}
      </div>

      <div className="gl">{w.proofLabel}</div>
      <div className="g">
        {r.proof && (
          <button
            className="it"
            disabled={!r.hasProof}
            onClick={() =>
              nav.go({
                name: "adminPaper",
                id,
                kind: r.proof!,
                title: r.proof === "id" ? w.idPhoto : w.licencePhoto,
              })
            }
          >
            <div className="tile" style={{ background: "#2a78c0" }}>
              <Icon name="doc" size={17} />
            </div>
            <span>
              {r.proof === "id" ? w.idPhoto : w.tradeLicence}
              {r.proof === "id" && <small className="sub">{w.noLicence}</small>}
            </span>
            <em className="lnk" style={{ padding: 0 }}>
              {r.hasProof ? w.view : "—"}
            </em>
          </button>
        )}
        {r.tin && (
          <div className="it">
            <div className="tile" style={{ background: "#8e8e93" }}>
              <Icon name="list" size={17} />
            </div>
            <span>{w.tin}</span>
            <em style={{ userSelect: "all", marginLeft: "auto" }}>{r.tin}</em>
          </div>
        )}
        {r.hasShopPhoto && (
          <button
            className="it"
            onClick={() => nav.go({ name: "adminPaper", id, kind: "shop", title: w.shopPhoto })}
          >
            <div className="tile" style={{ background: "#8e8e93" }}>
              <Icon name="camera" size={17} />
            </div>
            <span>{w.shopPhoto}</span>
            <em className="lnk" style={{ padding: 0 }}>
              {w.view}
            </em>
          </button>
        )}
      </div>

      {/* Paywall: the opening fee sent with the request, checked against the receipt. */}
      {r.fee && (
        <>
          <div className="gl">{w.feeOnRequest}</div>
          <div className="g nt lvs">
            <div className="it kv">
              <span>{w.toPay}</span>
              <em>{etb(r.fee.amountSantim)}</em>
            </div>
            <div className="it kv">
              <span>{w.paidBy}</span>
              <em>{r.fee.method ? w.payMethod[r.fee.method] : "—"}</em>
            </div>
            <div className="it kv">
              <span>{w.transactionNumber}</span>
              <em style={{ userSelect: "all" }}>{r.fee.reference ?? "—"}</em>
            </div>
            {r.fee.payment && (
              <div className="it kv">
                <span>{w.statusWord}</span>
                <em>{w.paymentStatus[r.fee.payment.status]}</em>
              </div>
            )}
          </div>
          <div className="g">
            <button
              className="it"
              disabled={!r.fee.hasReceipt}
              onClick={() => nav.go({ name: "adminPaper", id, kind: "receipt", title: w.receiptPhoto })}
            >
              <div className="tile" style={{ background: "#34c759" }}>
                <Icon name="cash" size={17} />
              </div>
              <span>{w.receiptPhoto}</span>
              <em className="lnk" style={{ padding: 0 }}>
                {r.fee.hasReceipt ? w.view : "—"}
              </em>
            </button>
          </div>
          {open && (
            <p className="gl" style={{ marginTop: -10 }}>
              {w.checkStatementNote} {w.feeWillBeConfirmed}
            </p>
          )}
        </>
      )}

      <div className="gl">{w.checks}</div>
      <div className="g nt">
        {check(r.checks.phoneShared, r.checks.phoneShared ? w.checkPhoneShared : w.checkPhoneNotShared)}
        {check(
          r.checks.phoneUsedBy.length === 0,
          r.checks.phoneUsedBy.length === 0
            ? w.checkPhoneFree
            : w.checkPhoneUsed(r.checks.phoneUsedBy.join(", ")),
        )}
        {r.tin &&
          check(
            r.checks.tinUsedBy.length === 0,
            r.checks.tinUsedBy.length === 0 ? w.checkTinFree : w.checkTinUsed(r.checks.tinUsedBy.join(", ")),
          )}
        {check(
          r.checks.missing.length === 0,
          r.checks.missing.length === 0 ? w.checkComplete : w.checkMissing,
        )}
      </div>
      {open && r.suggestedCode && (
        <p className="gl" style={{ marginTop: -10 }}>
          {w.approveMakes(r.suggestedCode)}
        </p>
      )}

      {open && (
        <div className="bar col">
          {confirm ? (
            <>
              <p style={{ fontSize: 14.5, color: "var(--ink)" }}>{w.approveConfirm(r.shopName, name)}</p>
              <div className="pair">
                <button className="pill grey" disabled={busy} onClick={() => setConfirm(false)}>
                  {w.keepOnTeam}
                </button>
                <button className="pill blue" disabled={busy} onClick={() => void approve()}>
                  {busy ? w.loading : w.approveNow}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="pair">
                <button
                  className="pill grey"
                  onClick={() => nav.go({ name: "adminDecide", id, kind: "ask", shopName: r.shopName })}
                >
                  {w.askForMore}
                </button>
                <button
                  className="pill blue"
                  disabled={r.checks.missing.length > 0}
                  onClick={() => {
                    haptic();
                    setConfirm(true);
                  }}
                >
                  {w.approve}
                </button>
              </div>
              <button
                className="lnk red"
                style={{ alignSelf: "center", padding: "4px 0 0" }}
                onClick={() =>
                  nav.go({
                    name: "adminDecide",
                    id,
                    kind: "decline",
                    shopName: r.shopName,
                    feeWaiting: r.fee?.payment?.status === "waiting",
                  })
                }
              >
                {w.decline}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** One private paper, fetched with the session and dropped when the page closes. */
/** A private photo (licence, ID, shop photo or payment receipt), read through the server. */
export function AdminPaperView({ path, title }: { path: string; title: string }) {
  const w = t();
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [n, setN] = useState(0);
  useEffect(() => {
    let url: string | null = null;
    let alive = true;
    apiBlob(path).then(
      (b) => {
        url = URL.createObjectURL(b);
        if (alive) setSrc(url);
        else URL.revokeObjectURL(url);
      },
      (e: Error) => alive && setError(e.message),
    );
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path, n]);
  if (error)
    return (
      <Failed
        text={error}
        retry={() => {
          setError("");
          setN((x) => x + 1);
        }}
      />
    );
  return (
    <div className="app">
      <PageTitle text={title} />
      {src ? <img className="paper" src={src} alt={title} /> : <Loading />}
      <p className="gl">{w.paperPrivate}</p>
    </div>
  );
}

/** Ask for more or decline: pick a ready reason or write one. The applicant reads it as written. */
export function AdminDecideView({
  id,
  kind,
  shopName,
  feeWaiting = false,
  nav,
}: {
  id: number;
  kind: "ask" | "decline";
  shopName: string;
  /** Declining with an opening fee still waiting: choose to send it back or reject it. */
  feeWaiting?: boolean;
  nav: Nav;
}) {
  const w = t();
  const [note, setNote] = useState("");
  const [refund, setRefund] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The ready reasons are a platform setting (step 3d-4c): a super admin can change them.
  const reasons = useLoad(() => api<{ ask: string[]; decline: string[] }>("/admin/reasons"), []);
  const presets = reasons.data ? (kind === "ask" ? reasons.data.ask : reasons.data.decline) : [];
  const send = async () => {
    setBusy(true);
    setError("");
    haptic("medium");
    try {
      await api<ShopRequest>(`/admin/requests/${id}/${kind}`, {
        body: kind === "decline" && feeWaiting ? { note: note.trim(), refund } : { note: note.trim() },
      });
      hapticNotify("success");
      nav.back();
    } catch (err) {
      hapticNotify("error");
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };
  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      <PageTitle text={kind === "ask" ? w.askForMore : w.decline} />
      <p className="lead">{kind === "ask" ? w.askLead(shopName) : w.declineLead(shopName)}</p>
      {error && <Notice text={error} error />}
      {reasons.error && !reasons.data && <Notice text={reasons.error} error />}
      <div className="gl">{w.readyReasons}</div>
      {!reasons.data && !reasons.error && (
        <div className="g">
          <div className="it">
            <span className="sub">{w.loading}</span>
          </div>
        </div>
      )}
      <div className="g">
        {presets.map((p) => (
          <button
            key={p}
            className="it tall"
            aria-pressed={note === p}
            onClick={() => {
              haptic();
              setNote(p);
            }}
          >
            <span>{p}</span>
            {note === p && (
              <div className="ck">
                <Icon name="check" size={20} />
              </div>
            )}
          </button>
        ))}
      </div>
      <div className="gl">{w.messageToApplicant}</div>
      <div className="g">
        <label className="it">
          <textarea
            value={note}
            maxLength={500}
            rows={4}
            onChange={(e) => setNote(e.target.value)}
            placeholder={w.writeReason}
          />
        </label>
      </div>
      <NeedLetters text={note} min={5} />
      {kind === "decline" && feeWaiting && (
        <div className="g">
          <div className="it tall">
            <span>
              {w.moneyReceived}
              <small className="sub">{w.feeMoneyReceivedNote}</small>
            </span>
            <Toggle on={refund} label={w.moneyReceived} disabled={busy} onChange={setRefund} />
          </div>
        </div>
      )}
      <div className="bar col">
        <button
          className={kind === "ask" ? "pill blue" : "pill blue red"}
          disabled={busy || letters(note) < 5}
          onClick={() => void send()}
        >
          {busy ? w.loading : kind === "ask" ? w.sendAsk : w.sendDecline}
        </button>
      </div>
    </div>
  );
}

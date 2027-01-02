import { useState } from "react";
import type { Nav } from "../App";
import { api, type Me } from "../lib/api";
import { t } from "../lib/i18n";
import { ts } from "../lib/i18n-sell";
import { letters } from "../lib/letters";
import { stepTime, useLoad } from "../lib/load";
import { etb } from "../lib/money";
import { useRemembered } from "../lib/remember";
import {
  say,
  type AdminId,
  type AdminThing,
  type AdminThings,
  type IdKind,
  type ThingTab,
} from "../lib/sell";
import { hapticNotify } from "../lib/telegram";
import { toSantim } from "../lib/variants";
import { Switch } from "./DeliveryView";
import { Row, Seg } from "./MoneyParts";
import { PhotoStrip } from "./PhotoParts";
import { ThingPicture } from "./ThingViews";
import { Chev, Failed, Loading, NeedLetters, Notice, PageTitle } from "./common";

/**
 * "Things to check" (1 January 2027, 6-sell.png, the fourth screen): the team looks at each thing a
 * person sells, with what looks wrong, and at the ID of everyone who sells for the first time. Only
 * a super admin or a reviewer sees IDs and says yes.
 */

const errorText = (err: unknown) => (err instanceof Error ? err.message : t().tryAgain);

export function AdminThingsView({ me, nav }: { me: Me; nav: Nav }) {
  const s = ts();
  const w = t();
  const [tab, setTab] = useRemembered<ThingTab>("admin:things:tab", "waiting");
  const load = useLoad(
    () => api<AdminThings>(`/admin/things?tab=${tab}`).then((d) => ({ ...d, tab })),
    [tab],
  );
  const [more, setMore] = useState<{
    tab: ThingTab;
    rows: AdminThings["things"];
    next: number | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const d = load.data?.tab === tab ? load.data : null;
  const extra = more?.tab === tab ? more : null;
  const rows = [...(d?.things ?? []), ...(extra?.rows ?? [])];
  const next = extra ? extra.next : (d?.next ?? null);
  const checks = me.platformRole !== "support";
  const waiting = load.data?.counts.waiting ?? 0;
  const loadMore = async () => {
    setBusy(true);
    try {
      const p = await api<AdminThings>(`/admin/things?tab=${tab}&after=${next}`);
      setMore({ tab, rows: [...(extra?.rows ?? []), ...p.things], next: p.next });
    } catch {
      // The button stays.
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="app wide">
      <PageTitle text={s.toCheck} />
      <Seg
        options={(["waiting", "live", "declined"] as const).map((x) => ({
          id: x,
          label: x === "waiting" && waiting ? `${s.tabs[x]} · ${waiting}` : s.tabs[x],
        }))}
        value={tab}
        onPick={setTab}
      />
      {checks && load.data && load.data.counts.ids > 0 && (
        <div className="g">
          <Row
            icon="people"
            colour="#5856d6"
            label={s.ids}
            value={load.data.counts.ids}
            onClick={() => nav.go({ name: "adminIds" })}
          />
        </div>
      )}
      {load.error && !d ? (
        <Failed text={load.error} retry={load.reload} />
      ) : !d ? (
        <Loading />
      ) : rows.length === 0 ? (
        <p className="empty">{s.noneToCheck}</p>
      ) : (
        <div className="g">
          {rows.map((x) => (
            <button
              key={x.thingId}
              className="it tall"
              onClick={() => nav.go({ name: "adminThing", id: x.thingId })}
            >
              <ThingPicture src={x.photo} />
              <span>
                {x.name}
                <small className="sub">{[etb(x.priceSantim), x.seller, say(x.area)].join(" · ")}</small>
                <small className="sub">
                  {[
                    stepTime(x.sentAt),
                    x.idStatus !== "approved" && (s.idState[x.idStatus ?? ""] ?? s.idNone),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
              {x.warnings > 0 && (
                <em>
                  <span className="cp no">{x.warnings}</span>
                </em>
              )}
              <Chev />
            </button>
          ))}
        </div>
      )}
      {d && next !== null && (
        <div style={{ padding: "0 16px 18px" }}>
          <button className="pill grey" disabled={busy} onClick={() => void loadMore()}>
            {busy ? w.loading : w.showMore}
          </button>
        </div>
      )}
      {me.platformRole === "super_admin" && d && <Places now={d.settings} onSaved={load.reload} />}
    </div>
  );
}

/** How many things are free for one person, and what one more costs. */
function Places({ now, onSaved }: { now: AdminThings["settings"]; onSaved: () => void }) {
  const s = ts();
  const [free, setFree] = useState(String(now.free));
  const [fee, setFee] = useState(String(now.feeSantim / 100));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const feeSantim = fee.trim() === "" || Number(fee) === 0 ? 0 : toSantim(fee);
  const n = Number(free);
  const ok = free.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= 100 && feeSantim !== null;
  const same = ok && n === now.free && feeSantim === now.feeSantim;
  const save = async () => {
    setBusy(true);
    setNote(null);
    try {
      await api("/admin/things/settings", { method: "PUT", body: { free: n, feeSantim } });
      hapticNotify("success");
      setNote({ text: s.saved, error: false });
      onSaved();
    } catch (err) {
      hapticNotify("error");
      setNote({ text: errorText(err), error: true });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="gl">{s.settings}</div>
      <div className="g nt">
        <label className="it">
          <span>{s.freePlaces}</span>
          <input
            className="numin"
            inputMode="numeric"
            value={free}
            maxLength={3}
            onChange={(e) => setFree(e.target.value.replace(/\D/g, ""))}
          />
        </label>
        <label className="it tall">
          <span>
            {s.feeOne}
            <small className="sub">{s.feeZero}</small>
          </span>
          <input
            className="numin"
            inputMode="decimal"
            value={fee}
            maxLength={10}
            onChange={(e) => setFee(e.target.value.replace(/[^\d.,]/g, ""))}
          />
        </label>
        {!same && (
          <button className="it" disabled={!ok || busy} onClick={() => void save()}>
            <span className="sl-link">{t().save}</span>
          </button>
        )}
      </div>
      {note && <Notice text={note.text} error={note.error} />}
    </>
  );
}

export function AdminThingView({ id, nav }: { id: number; nav: Nav }) {
  const s = ts();
  const w = t();
  const load = useLoad(() => api<AdminThing>(`/admin/things/${id}`), [id]);
  const [refusing, setRefusing] = useState(false);
  const [note, setNote] = useState("");
  const [refund, setRefund] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (load.error && !load.data) return <Failed text={load.error} retry={load.reload} />;
  const x = load.data;
  if (!x) return <Loading />;
  const run = async (path: string, body: object) => {
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/things/${id}/${path}`, { body });
      hapticNotify("success");
      setRefusing(false);
      setNote("");
      load.reload();
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
      // Changed or decided meanwhile: show how it is now.
      load.reload();
    } finally {
      setBusy(false);
    }
  };
  const decide = x.status === "waiting" && x.canDecide;
  const takeDown = x.status === "live";
  const bad = x.warnings;
  return (
    <div className="app wide" style={{ paddingBottom: decide || takeDown ? 230 : 40 }}>
      <PageTitle text={x.name} />
      {error && <Notice text={error} error />}
      <PhotoStrip srcs={x.photos} />
      <div className="dt">
        <h1>{x.name}</h1>
        <div className="pr">{etb(x.priceSantim)}</div>
        <div className="sl-caps">
          <span className="cap2 ac">{s.conditions[x.condition]}</span>
          {x.talks && <span className="cap2 ok">{s.talks}</span>}
          <span className="cap2 sl-plain">{say(x.kind)}</span>
        </div>
      </div>
      {(bad.lowPrice || bad.usedPhoto.length > 0 || bad.newAccount || x.before || x.reports > 0) && (
        <div className="sl-warns">
          {bad.lowPrice && <p className="red">{s.lowPrice(etb(bad.lowPrice.usualSantim))}</p>}
          {bad.usedPhoto.length > 0 && <p className="amber">{s.usedPhoto}</p>}
          {x.reports > 0 && <p className="red">{s.reportsN(x.reports)}</p>}
          {bad.newAccount && <p>{s.newAccount}</p>}
          {x.before && <p>{s.beforeOk}</p>}
        </div>
      )}
      {bad.usedPhoto.length > 0 && (
        <div className="g">
          {bad.usedPhoto.map((o) => (
            <button key={o.id} className="it tall" onClick={() => nav.go({ name: "adminThing", id: o.id })}>
              <ThingPicture src={o.photo} />
              <span>
                {o.name}
                <small className="sub">{[o.seller, s.status[o.status]].join(" · ")}</small>
              </span>
              <Chev />
            </button>
          ))}
        </div>
      )}
      {x.description && <p className="desc">{x.description}</p>}
      <div className="g nt">
        <button
          className="it kv"
          disabled={!x.canDecide}
          onClick={() => nav.go({ name: "adminBuyer", id: x.sellerId })}
        >
          <span>{s.seller}</span>
          <em>{x.seller.name}</em>
          {x.canDecide && <Chev />}
        </button>
        <div className="it kv">
          <span>{s.joined}</span>
          <em>{stepTime(x.seller.since)}</em>
        </div>
        <button
          className="it kv"
          disabled={!x.canDecide || !x.idStatus}
          onClick={() => nav.go({ name: "adminId", id: x.sellerId })}
        >
          <span>{s.idOf}</span>
          <em>{x.idStatus ? s.idState[x.idStatus] : s.idNone}</em>
          {x.canDecide && x.idStatus && <Chev />}
        </button>
        <div className="it kv">
          <span>{s.others}</span>
          <em>{s.othersN(x.others.live, x.others.declined)}</em>
        </div>
        <div className="it kv">
          <span>{s.area}</span>
          <em>{say(x.area)}</em>
        </div>
        <div className="it kv">
          <span>{s.sentAt}</span>
          <em>{stepTime(x.sentAt)}</em>
        </div>
        {x.extra && (
          <div className="it kv">
            <span>{s.paidPlace}</span>
            <em>{x.paid ? w.paymentStatus.confirmed : w.paymentStatus.waiting}</em>
          </div>
        )}
        <div className="it kv">
          <span>{w.statusWord}</span>
          <em>{s.status[x.status]}</em>
        </div>
      </div>
      {x.note && <Notice text={x.note} />}
      {(decide || takeDown) && (
        <div className="bar col">
          {refusing ? (
            <>
              <p className="sl-lead">{s.refuseLead}</p>
              <textarea
                className="reason"
                rows={2}
                maxLength={300}
                value={note}
                aria-label={s.refuseHint}
                placeholder={s.refuseHint}
                onChange={(e) => setNote(e.target.value)}
              />
              <NeedLetters text={note} min={5} />
              {x.extra && x.paid && (
                <div className="sl-refund">
                  <span>{s.sendBack}</span>
                  <Switch on={refund} label={s.sendBack} onChange={setRefund} />
                </div>
              )}
              <div className="pair">
                <button className="pill grey" disabled={busy} onClick={() => setRefusing(false)}>
                  {w.cancel}
                </button>
                <button
                  className="pill red"
                  disabled={busy || letters(note) < 5}
                  onClick={() =>
                    void run("decline", {
                      reason: note.trim(),
                      ...(x.extra && x.paid ? { refund } : {}),
                    })
                  }
                >
                  {busy ? w.loading : takeDown ? s.takeDown : s.refuse}
                </button>
              </div>
            </>
          ) : (
            <>
              {decide && x.idStatus !== "approved" && <p className="sl-lead">{s.idFirst}</p>}
              <div className="pair">
                <button className="pill grey" disabled={busy} onClick={() => setRefusing(true)}>
                  {takeDown ? s.takeDown : s.refuse}
                </button>
                {decide && (
                  <button
                    className="pill blue"
                    disabled={busy || x.idStatus !== "approved"}
                    onClick={() => void run("approve", { seen: x.seen })}
                  >
                    {busy ? w.loading : s.approve}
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

// ── IDs ──────────────────────────────────────────────────────

export function AdminIdsView({ nav }: { nav: Nav }) {
  const s = ts();
  const load = useLoad(
    () => api<{ ids: Array<{ userId: number; name: string; kind: IdKind; at: string }> }>("/admin/ids"),
    [],
  );
  if (load.error && !load.data) return <Failed text={load.error} retry={load.reload} />;
  if (!load.data) return <Loading />;
  return (
    <div className="app wide">
      <PageTitle text={s.ids} />
      {load.data.ids.length === 0 ? (
        <p className="empty">{s.noneToCheck}</p>
      ) : (
        <div className="g nt">
          {load.data.ids.map((x) => (
            <Row
              key={x.userId}
              label={x.name}
              sub={[s.idKind[x.kind], stepTime(x.at)].join(" · ")}
              onClick={() => nav.go({ name: "adminId", id: x.userId })}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** One person's ID. The photo opens on its own page, and each opening is written down. */
export function AdminIdView({ id, nav }: { id: number; nav: Nav }) {
  const s = ts();
  const w = t();
  const load = useLoad(() => api<AdminId>(`/admin/ids/${id}`), [id]);
  const [doing, setDoing] = useState<"ask" | "decline" | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (load.error && !load.data) return <Failed text={load.error} retry={load.reload} />;
  const x = load.data;
  if (!x) return <Loading />;
  const decide = async (decision: "approve" | "ask" | "decline") => {
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/ids/${id}`, { body: { decision, sentAt: x.sentAt, note: note.trim() || null } });
      hapticNotify("success");
      setDoing(null);
      setNote("");
      load.reload();
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
      load.reload();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="app wide" style={{ paddingBottom: x.status === "waiting" ? 250 : 40 }}>
      <PageTitle text={s.idOf} />
      {error && <Notice text={error} error />}
      <div className="g nt">
        <button className="it kv" onClick={() => nav.go({ name: "adminBuyer", id })}>
          <span>{s.seller}</span>
          <em>{x.name}</em>
          <Chev />
        </button>
        <div className="it kv">
          <span>{s.phoneWord}</span>
          <em>{x.phone ?? "–"}</em>
        </div>
        <div className="it kv">
          <span>{s.idWhich}</span>
          <em>{s.idKind[x.kind]}</em>
        </div>
        <div className="it kv">
          <span>{s.joined}</span>
          <em>{stepTime(x.joinedAt)}</em>
        </div>
        <div className="it kv">
          <span>{s.sentAt}</span>
          <em>{stepTime(x.sentAt)}</em>
        </div>
        <div className="it kv">
          <span>{w.statusWord}</span>
          <em>{s.idState[x.status]}</em>
        </div>
      </div>
      {x.sameNumber > 0 && (
        <div className="sl-warns">
          <p className="red">{s.idSame(x.sameNumber)}</p>
        </div>
      )}
      {x.hasPhoto && (
        <div className="g">
          <Row
            icon="camera"
            colour="#5856d6"
            label={s.idPhotoOpen}
            sub={s.idPhotoOpenSub}
            onClick={() => nav.go({ name: "adminIdPhoto", id })}
          />
        </div>
      )}
      {x.note && <Notice text={x.note} />}
      {x.status === "waiting" && (
        <div className="bar col">
          {doing ? (
            <>
              <p className="sl-lead">{doing === "decline" ? s.idDeclineNote : s.idNote}</p>
              <textarea
                className="reason"
                rows={2}
                maxLength={300}
                value={note}
                aria-label={s.refuseHint}
                placeholder={s.refuseHint}
                onChange={(e) => setNote(e.target.value)}
              />
              <NeedLetters text={note} min={5} />
              <div className="pair">
                <button className="pill grey" disabled={busy} onClick={() => setDoing(null)}>
                  {w.cancel}
                </button>
                <button
                  className={`pill ${doing === "decline" ? "red" : "blue"}`}
                  disabled={busy || letters(note) < 5}
                  onClick={() => void decide(doing)}
                >
                  {busy ? w.loading : doing === "decline" ? s.idDecline : w.send}
                </button>
              </div>
            </>
          ) : (
            <>
              <button className="pill blue" disabled={busy} onClick={() => void decide("approve")}>
                {busy ? w.loading : s.idApprove}
              </button>
              <div className="pair">
                <button className="pill grey" disabled={busy} onClick={() => setDoing("ask")}>
                  {s.idAskAgain}
                </button>
                <button className="pill grey red-text" disabled={busy} onClick={() => setDoing("decline")}>
                  {s.idDecline}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

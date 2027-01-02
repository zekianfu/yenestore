import { useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { api } from "../lib/api";
import { t } from "../lib/i18n";
import { ts } from "../lib/i18n-sell";
import { letters } from "../lib/letters";
import { useLeaveGuard, allowLeave } from "../lib/leave-guard";
import { stepTime, useLoad } from "../lib/load";
import { etb } from "../lib/money";
import { uploadTo } from "../lib/photo";
import {
  PROBLEM_ANSWERS,
  PROBLEM_REASONS,
  type OrderProblem,
  type Problem,
  type ProblemAnswer,
  type ProblemReason,
  type ShopProblem,
  type TeamProblem,
  type TeamProblemRow,
} from "../lib/sell";
import { haptic, hapticNotify } from "../lib/telegram";
import { Switch } from "./DeliveryView";
import { Choices, Row, Seg } from "./MoneyParts";
import { PhotoPicks, PrivatePhotos, type Picked } from "./PhotoParts";
import { Chev, Failed, Loading, NeedLetters, Notice, PageTitle } from "./common";

/**
 * "Problem with my order" (1 January 2027): the buyer tells the shop what is wrong, the shop says
 * what it will do, and only when that doesn't help the buyer asks Yene Store to look. No money
 * moves through Yene Store.
 */

const errorText = (err: unknown) => (err instanceof Error ? err.message : t().tryAgain);
const CHIP: Record<Problem["status"], string> = {
  open: "wa",
  answered: "ac",
  team: "wa",
  solved: "ok",
  closed: "ok",
};
const StatusChip = ({ p }: { p: Problem }) => (
  <span className={`cp ${CHIP[p.status]}`}>{ts().problemStatus[p.status]}</span>
);

/** What was said so far, in the order it happened: the buyer, the shop, then Yene Store. */
function Story({
  p,
  photos,
  buyer,
  chip = true,
}: {
  p: Problem;
  photos: string;
  buyer?: boolean;
  chip?: boolean;
}) {
  const s = ts();
  return (
    <div className="g pr-story">
      <div>
        <small>
          {[buyer ? s.youTold : s.buyerTold, stepTime(p.at)].join(" · ")}
          {chip && <StatusChip p={p} />}
        </small>
        <b>{s.reasons[p.reason]}</b>
        {p.body && <p>{p.body}</p>}
        {p.photos > 0 && <PrivatePhotos path={photos} count={p.photos} />}
      </div>
      {p.answer && (
        <div>
          <small>{p.answeredAt && stepTime(p.answeredAt)}</small>
          <b>{s.answers[p.answer]}</b>
          {p.answerNote && <p>{p.answerNote}</p>}
        </div>
      )}
      {p.outcome && (
        <div>
          <small>{[s.decided, p.closedAt && stepTime(p.closedAt)].filter(Boolean).join(" · ")}</small>
          <p>{p.outcome}</p>
        </div>
      )}
    </div>
  );
}

// ── The buyer ────────────────────────────────────────────────

/** On the order page: tell about a problem, or see how it goes. Draws nothing when neither fits. */
export function OrderProblemPart({
  code,
  id,
  status,
  nav,
}: {
  code: string;
  id: string;
  status: string;
  nav: Nav;
}) {
  const s = ts();
  const load = useLoad(() => api<OrderProblem>(`/shops/${code}/orders/${id}/problem`), [code, id, status]);
  const d = load.data;
  if (!d || (!d.problem && !d.canTell)) return null;
  return (
    <div className="g">
      <Row
        icon="alert"
        colour="#ff3b30"
        label={d.problem ? s.problemTitle : s.problemRow}
        sub={d.problem ? s.reasons[d.problem.reason] : s.problemRowSub}
        value={d.problem ? <StatusChip p={d.problem} /> : undefined}
        onClick={() => nav.go({ name: "problem", code, id })}
      />
    </div>
  );
}

export function ProblemView({ code, id }: { code: string; id: string }) {
  const s = ts();
  const path = `/shops/${code}/orders/${id}/problem`;
  const load = useLoad(() => api<OrderProblem>(path), [path]);
  const [reason, setReason] = useState<ProblemReason | null>(null);
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [now] = useState(() => Date.now());
  const p = load.data?.problem ?? null;
  useLeaveGuard(!p && !busy && (text.trim() !== "" || photos.length > 0));

  if (load.error && !load.data) return <Failed text={load.error} retry={load.reload} />;
  if (!load.data) return <Loading />;

  const run = async (act: () => Promise<OrderProblem>) => {
    setBusy(true);
    setError(null);
    try {
      load.setData(await act());
      hapticNotify("success");
      allowLeave();
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  if (!p)
    return (
      <div className="app" style={{ paddingBottom: 120 }}>
        <PageTitle text={s.problemTitle} />
        {error && <Notice text={error} error />}
        <div className="gl">{s.problemWhat}</div>
        <div className="g nt">
          {PROBLEM_REASONS.map((r) => (
            <button
              key={r}
              className="it"
              aria-pressed={reason === r}
              onClick={() => {
                haptic();
                setReason(r);
              }}
            >
              <span>{s.reasons[r]}</span>
              {reason === r && (
                <span className="sl-tick">
                  <Icon name="check" size={20} />
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="gl">{s.problemMore}</div>
        <div style={{ padding: "0 16px 16px" }}>
          <textarea
            className="reason"
            rows={3}
            maxLength={1000}
            value={text}
            aria-label={s.problemMore}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <div className="gl">{s.problemPhotos}</div>
        <PhotoPicks
          photos={photos}
          onChange={setPhotos}
          max={3}
          upload={(f) => uploadTo(`/shops/${code}/orders/${id}/problem-photo`, f)}
          onBusy={setUploading}
          onError={setError}
        />
        <p className="foot">{s.problemFoot}</p>
        <div className="bar col">
          {reason === "other" && <NeedLetters text={text} min={5} />}
          <button
            className="pill blue"
            disabled={
              !reason || busy || uploading || !load.data.canTell || (reason === "other" && letters(text) < 5)
            }
            onClick={() =>
              void run(() =>
                api<OrderProblem>(path, {
                  body: { reason, body: text.trim() || null, photos: photos.map((x) => x.key) },
                }),
              )
            }
          >
            {busy ? t().loading : s.problemSend}
          </button>
        </div>
      </div>
    );

  const over = p.status === "solved" || p.status === "closed";
  const canAsk = p.teamFrom !== null && Date.parse(p.teamFrom) <= now;
  return (
    <div className="app" style={{ paddingBottom: over ? 40 : 190 }}>
      <PageTitle text={s.problemTitle} />
      {error && <Notice text={error} error />}
      <Story p={p} photos={`${path}/photos`} buyer />
      {p.status === "team" && <p className="foot">{s.teamOn}</p>}
      {p.status === "open" && !canAsk && p.teamFrom && (
        <p className="foot">{s.teamLater(stepTime(p.teamFrom))}</p>
      )}
      {!over && (
        <div className="bar col">
          <button
            className="pill blue"
            disabled={busy}
            onClick={() => void run(() => api<OrderProblem>(`${path}/solved`, { method: "POST", body: {} }))}
          >
            {s.isSolved}
          </button>
          {canAsk && (
            <button className="pill grey" disabled={busy} onClick={() => setAsking(true)}>
              {s.askTeam}
            </button>
          )}
        </div>
      )}
      {asking && (
        <AskTeam
          busy={busy}
          onYes={() => void run(() => api<OrderProblem>(`${path}/team`, { method: "POST", body: {} }))}
          onNo={() => setAsking(false)}
        />
      )}
    </div>
  );
}

function AskTeam({ busy, onYes, onNo }: { busy: boolean; onYes: () => void; onNo: () => void }) {
  const s = ts();
  return (
    <div className="sheet-bg" onClick={onNo}>
      <div
        className="sheet leave-sheet"
        role="dialog"
        aria-label={s.askTeam}
        onClick={(e) => e.stopPropagation()}
      >
        <h2>
          {s.askTeam}
          <small>{s.askTeamAsk}</small>
        </h2>
        <div className="leave-acts">
          <button className="pill blue" disabled={busy} onClick={onYes}>
            {s.askTeam}
          </button>
          <button className="pill grey" disabled={busy} onClick={onNo}>
            {t().cancel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── The shop ─────────────────────────────────────────────────

interface ShopPageOf {
  problems: ShopProblem[];
  next: number | null;
  open: number;
}

export function ShopProblemsView({ code, canAnswer, nav }: { code: string; canAnswer: boolean; nav: Nav }) {
  const s = ts();
  const w = t();
  const [tab, setTab] = useState<"open" | "all">("open");
  const load = useLoad(
    () => api<ShopPageOf>(`/manage/${code}/problems?tab=${tab}`).then((d) => ({ ...d, tab })),
    [code, tab],
  );
  const d = load.data?.tab === tab ? load.data : null;
  const [older, setOlder] = useState<{ tab: string; rows: ShopProblem[]; next: number | null } | null>(null);
  const more = older?.tab === tab ? older : null;
  const next = more ? more.next : (d?.next ?? null);
  const [busy, setBusy] = useState(false);
  const loadMore = async () => {
    setBusy(true);
    try {
      const page = await api<ShopPageOf>(`/manage/${code}/problems?tab=${tab}&after=${next}`);
      setOlder({ tab, rows: [...(more?.rows ?? []), ...page.problems], next: page.next });
    } catch {
      // The button stays.
    } finally {
      setBusy(false);
    }
  };
  const rows = [...(d?.problems ?? []), ...(more?.rows ?? [])];
  const n = load.data?.open ?? 0;
  return (
    <div className="app own">
      <PageTitle text={s.orderProblems} />
      <Seg
        options={[
          { id: "open", label: n ? `${s.openWord} · ${n}` : s.openWord },
          { id: "all", label: s.all },
        ]}
        value={tab}
        onPick={setTab}
      />
      {load.error && !d ? (
        <Failed text={load.error} retry={load.reload} />
      ) : !d ? (
        <Loading />
      ) : rows.length === 0 ? (
        <p className="empty">{tab === "open" ? s.noProblems : s.noProblemsAll}</p>
      ) : (
        rows.map((p) => (
          <ShopProblemCard
            key={p.id}
            code={code}
            p={p}
            canAnswer={canAnswer}
            nav={nav}
            onDone={() => {
              setOlder(null);
              load.reload();
            }}
          />
        ))
      )}
      {d && next !== null && (
        <div style={{ padding: "0 16px 18px" }}>
          <button className="pill grey" disabled={busy} onClick={() => void loadMore()}>
            {busy ? w.loading : w.showMore}
          </button>
        </div>
      )}
    </div>
  );
}

function ShopProblemCard({
  code,
  p,
  canAnswer,
  nav,
  onDone,
}: {
  code: string;
  p: ShopProblem;
  canAnswer: boolean;
  nav: Nav;
  onDone: () => void;
}) {
  const s = ts();
  const [answer, setAnswer] = useState<ProblemAnswer | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const waits = p.status === "open";
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/manage/${code}/problems/${p.id}`, { body: { answer, note: note.trim() || null } });
      hapticNotify("success");
      onDone();
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="gl pr-head">
        <span>{[s.order(p.orderNumber), p.buyerName].join(" · ")}</span>
        <StatusChip p={p} />
      </div>
      <Story p={p} photos={`/manage/${code}/problems/${p.id}/photos`} chip={false} />
      <div className="g nt pr-after">
        <button className="it" onClick={() => nav.go({ name: "manageOrder", code, number: p.orderNumber })}>
          <span>
            {s.openOrder}
            <small className="sub">
              {p.items.map((i) => (i.qty > 1 ? `${i.qty} × ${i.name}` : i.name)).join(", ")}
            </small>
          </span>
          <Chev />
        </button>
      </div>
      {waits && !canAnswer && <p className="foot">{s.onlyEditors}</p>}
      {waits && canAnswer && (
        <div className="pr-answer">
          <b>{s.whatWillYouDo}</b>
          <Choices
            options={PROBLEM_ANSWERS.map((a) => ({ id: a, label: s.will[a] }))}
            value={answer}
            onPick={setAnswer}
          />
          {answer && (
            <>
              <textarea
                className="reason"
                rows={2}
                maxLength={500}
                value={note}
                aria-label={s.willNote}
                placeholder={s.willNoteHint}
                onChange={(e) => setNote(e.target.value)}
              />
              {answer === "explain" && <NeedLetters text={note} min={5} />}
              {error && <Notice text={error} error />}
              <button
                className="pill blue"
                disabled={busy || (answer === "explain" && letters(note) < 5)}
                onClick={() => void send()}
              >
                {busy ? t().loading : s.willSend}
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}

// ── Yene Store's team ────────────────────────────────────────

export function AdminProblemsView({ nav }: { nav: Nav }) {
  const s = ts();
  const [tab, setTab] = useState<"waiting" | "all">("waiting");
  const load = useLoad(
    () =>
      api<{ problems: TeamProblemRow[]; next: number | null }>(`/admin/problems?tab=${tab}`).then((d) => ({
        ...d,
        tab,
      })),
    [tab],
  );
  const d = load.data?.tab === tab ? load.data : null;
  return (
    <div className="app wide">
      <PageTitle text={s.orderProblems} />
      <Seg
        options={[
          { id: "waiting", label: s.openWord },
          { id: "all", label: s.all },
        ]}
        value={tab}
        onPick={setTab}
      />
      {load.error && !d ? (
        <Failed text={load.error} retry={load.reload} />
      ) : !d ? (
        <Loading />
      ) : d.problems.length === 0 ? (
        <p className="empty">{tab === "waiting" ? s.noProblems : s.noProblemsAll}</p>
      ) : (
        <div className="g nt">
          {d.problems.map((p) => (
            <button key={p.id} className="it tall" onClick={() => nav.go({ name: "adminProblem", id: p.id })}>
              <span>
                {s.reasons[p.reason]}
                <small className="sub">{[p.shop, s.order(p.orderNumber), p.buyer].join(" · ")}</small>
                <small className="sub">
                  {p.teamAt ? s.teamAskedAt(stepTime(p.teamAt)) : stepTime(p.at)} <StatusChip p={p} />
                </small>
              </span>
              <Chev />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminProblemView({ id, nav }: { id: number; nav: Nav }) {
  const s = ts();
  const w = t();
  const load = useLoad(() => api<TeamProblem>(`/admin/problems/${id}`), [id]);
  const [deciding, setDeciding] = useState(false);
  /** Null: as the shop had answered, until someone taps. */
  const [back, setBack] = useState<boolean | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useLeaveGuard(!busy && text.trim() !== "");
  if (load.error && !load.data) return <Failed text={load.error} retry={load.reload} />;
  const p = load.data;
  if (!p) return <Loading />;
  const close = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/problems/${id}/close`, {
        body: { outcome: text.trim(), moneyBack: back ?? p.answer === "refund" },
      });
      hapticNotify("success");
      setDeciding(false);
      setText("");
      load.reload();
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="app wide" style={{ paddingBottom: p.status === "team" ? 230 : 40 }}>
      <PageTitle text={s.order(p.orderNumber)} />
      {error && <Notice text={error} error />}
      <Story p={p} photos={`/admin/problems/${id}/photos`} />
      <div className="g nt">
        <button className="it kv" onClick={() => nav.go({ name: "adminShop", id: p.shop.id })}>
          <span>{w.shopWord}</span>
          <em>{p.shop.name}</em>
          <Chev />
        </button>
        <div className="it kv">
          <span>{w.buyer}</span>
          <em>{[p.buyer, p.phone].filter(Boolean).join(" · ")}</em>
        </div>
        {p.items.map((i, n) => (
          <div key={n} className="it kv">
            <span>{i.name}</span>
            <em>× {i.qty}</em>
          </div>
        ))}
        <div className="it kv">
          <span>{w.total}</span>
          <em>{etb(p.totalSantim)}</em>
        </div>
        <div className="it kv">
          <span>{w.statusWord}</span>
          <em>
            {[w.status[p.orderStatus as keyof typeof w.status], p.deliveredAt && stepTime(p.deliveredAt)]
              .filter(Boolean)
              .join(" · ")}
          </em>
        </div>
        <div className="it kv">
          <span>{s.otherProblems}</span>
          <em>{s.otherProblemsN(p.others.shop, p.others.buyer)}</em>
        </div>
      </div>
      {p.status === "team" && (
        <div className="bar col">
          {deciding ? (
            <>
              <p className="sl-lead">{s.teamDecideLead}</p>
              <textarea
                className="reason"
                rows={3}
                maxLength={500}
                value={text}
                aria-label={s.teamDecide}
                placeholder={s.teamDecide}
                onChange={(e) => setText(e.target.value)}
              />
              <NeedLetters text={text} min={5} />
              <div className="g nt">
                <div className="it tall">
                  <span>
                    {s.moneyBack}
                    <small className="sub">{s.moneyBackNote}</small>
                  </span>
                  <Switch
                    on={back ?? p.answer === "refund"}
                    label={s.moneyBack}
                    disabled={busy}
                    onChange={setBack}
                  />
                </div>
              </div>
              <div className="pair">
                <button className="pill grey" disabled={busy} onClick={() => setDeciding(false)}>
                  {w.cancel}
                </button>
                <button
                  className="pill blue"
                  disabled={busy || letters(text) < 5}
                  onClick={() => void close()}
                >
                  {busy ? w.loading : s.close}
                </button>
              </div>
            </>
          ) : (
            <button className="pill blue" onClick={() => setDeciding(true)}>
              {s.teamDecide}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

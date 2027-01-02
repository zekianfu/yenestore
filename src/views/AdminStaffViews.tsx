import { useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import {
  api,
  ApiError,
  type Me,
  type PlatformRole,
  type RecordPage,
  type RecordRow,
  type StaffInviteLink,
  type StaffInvitePreview,
  type StaffList,
  type SwitchRow,
} from "../lib/api";
import { shortWhen } from "../lib/admin";
import { t } from "../lib/i18n";
import { initials } from "../lib/initials";
import { useLoad, when } from "../lib/load";
import { haptic, hapticNotify, openTelegram } from "../lib/telegram";
import { Center, Chev, Failed, Loading, Notice, PageTitle } from "./common";

/**
 * Super admin, step 3d-4: Yene Store's own staff (invite with a one-time link, change a role,
 * remove), and the record of who did what. Only a super admin opens these pages; the server
 * checks the role on every request.
 */

const ROLES: PlatformRole[] = ["super_admin", "reviewer", "support"];
const ROLE_COLOUR: Record<PlatformRole, string> = {
  super_admin: "#ff3b30",
  reviewer: "#ff9500",
  support: "#8e8e93",
};
const ROLE_ICON: Record<PlatformRole, string> = { super_admin: "shop", reviewer: "doc", support: "chat" };
const errorText = (err: unknown) =>
  err instanceof ApiError || err instanceof Error ? err.message : String(err);

function StaffRoleRows({
  role,
  disabled,
  onPick,
}: {
  role: PlatformRole;
  disabled?: boolean;
  onPick: (r: PlatformRole) => void;
}) {
  const w = t();
  return (
    <div className="g">
      {ROLES.map((r) => (
        <button
          className="it tall"
          key={r}
          disabled={disabled}
          aria-pressed={role === r}
          onClick={() => {
            haptic();
            onPick(r);
          }}
        >
          <div className="tile" style={{ background: ROLE_COLOUR[r] }}>
            <Icon name={ROLE_ICON[r]} size={17} />
          </div>
          <span>
            {w.roleName[r]}
            <small className="sub">{w.roleNoteStaff[r]}</small>
          </span>
          {role === r && (
            <div className="ck">
              <Icon name="check" size={20} />
            </div>
          )}
        </button>
      ))}
    </div>
  );
}

export function AdminStaffView({ nav }: { nav: Nav }) {
  const w = t();
  const list = useLoad(() => api<StaffList>("/admin/staff"), []);
  const [error, setError] = useState<string | null>(null);
  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;
  if (!list.data) return <Loading />;
  const { people, invites } = list.data;

  const cancel = async (id: number) => {
    setError(null);
    haptic();
    try {
      list.setData(await api<StaffList>(`/admin/staff/invites/${id}`, { method: "DELETE" }));
    } catch (err) {
      setError(errorText(err));
      list.reload();
    }
  };

  return (
    <div className="app wide">
      <PageTitle text={w.staff} />
      {error && <Notice text={error} error />}
      <div className="cols">
        <div>
          <div className="g">
            {people.map((p) => (
              <button
                className="it tall"
                key={p.userId}
                disabled={p.isYou}
                onClick={() => nav.go({ name: "adminStaffMember", userId: p.userId })}
              >
                <div className="tile av" style={{ background: ROLE_COLOUR[p.role] }}>
                  {initials(p.name)}
                </div>
                <span>
                  {p.name}
                  {p.isYou ? ` (${w.you})` : ""}
                  <span className="sub">
                    {w.roleName[p.role]}
                    {p.username ? ` · @${p.username}` : ""}
                  </span>
                </span>
                {!p.isYou && <Chev />}
              </button>
            ))}
          </div>
        </div>
        <div>
          {invites.length > 0 && (
            <>
              <div className="gl">{w.waitingLinks}</div>
              <div className="g nt">
                {invites.map((i) => (
                  <div className="it tall" key={i.id}>
                    <span>
                      {w.inviteFor(w.roleName[i.role]!)}
                      <span className="sub">{w.linkBy(i.by, when(i.expiresAt))}</span>
                    </span>
                    <button className="lnk red" onClick={() => void cancel(i.id)}>
                      {w.cancelInvite}
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
          <div className="g">
            <button className="it" onClick={() => nav.go({ name: "adminStaffInvite" })}>
              <div className="tile" style={{ background: "#34c759" }}>
                <Icon name="plus" size={18} />
              </div>
              <span style={{ color: "var(--a-ink, var(--a))" }}>{w.inviteStaff}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** One staff member: change their role, or remove them. Not shown for yourself. */
export function AdminStaffMemberView({ userId, nav }: { userId: number; nav: Nav }) {
  const w = t();
  const list = useLoad(() => api<StaffList>("/admin/staff"), []);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [confirming, setConfirming] = useState(false);
  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;
  if (!list.data) return <Loading />;
  const p = list.data.people.find((x) => x.userId === userId);
  if (!p) return <Center title={w.notAvailable} />;
  if (p.isYou) return <Center title={w.notAvailable} text={w.cantChangeYourself} />;

  const pick = async (role: PlatformRole) => {
    if (role === p.role) return;
    setBusy(true);
    setNotice(null);
    try {
      list.setData(await api<StaffList>(`/admin/staff/${userId}/role`, { body: { role } }));
      hapticNotify("success");
      setNotice({ text: w.roleChanged });
    } catch (err) {
      hapticNotify("error");
      setNotice({ text: errorText(err), error: true });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await api<StaffList>(`/admin/staff/${userId}`, { method: "DELETE" });
      hapticNotify("success");
      nav.back();
    } catch (err) {
      hapticNotify("error");
      setNotice({ text: errorText(err), error: true });
      setBusy(false);
    }
  };

  return (
    <div className="app">
      <div className="who">
        <div className="av big" style={{ background: ROLE_COLOUR[p.role] }}>
          {initials(p.name)}
        </div>
        <h1>{p.name}</h1>
        <p>
          {p.username ? `@${p.username} · ` : ""}
          {w.staffSince(shortWhen(p.since))}
        </p>
      </div>
      {notice && <Notice text={notice.text} error={notice.error} />}
      <div className="gl">{w.role}</div>
      <StaffRoleRows role={p.role} disabled={busy} onPick={(r) => void pick(r)} />
      {confirming ? (
        <>
          <p className="gl">{w.removeStaffConfirm(p.name)}</p>
          <div className="g nt">
            <button className="it" disabled={busy} onClick={() => void remove()}>
              <span style={{ color: "var(--red)" }}>{w.remove}</span>
            </button>
            <button className="it" disabled={busy} onClick={() => setConfirming(false)}>
              <span>{w.keepOnStaff}</span>
            </button>
          </div>
        </>
      ) : (
        <button className="cx" disabled={busy} onClick={() => setConfirming(true)}>
          {w.removeFromStaff}
        </button>
      )}
    </div>
  );
}

/** Invite someone: pick a role, get a one-time link, send it in Telegram. */
export function AdminStaffInviteView() {
  const w = t();
  const [role, setRole] = useState<PlatformRole>("support");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<StaffInviteLink | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const create = async () => {
    setBusy(true);
    setError(null);
    haptic("medium");
    try {
      setMade(await api<StaffInviteLink>("/admin/staff/invites", { body: { role } }));
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (made) {
    const share = () =>
      openTelegram(
        `https://t.me/share/url?url=${encodeURIComponent(made.link)}&text=${encodeURIComponent(w.staffShareText)}`,
      );
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(made.link);
        setCopied(true);
        setCopyFailed(false);
        hapticNotify("success");
      } catch {
        setCopied(false);
        setCopyFailed(true);
        hapticNotify("error");
      }
    };
    return (
      <div className="app" style={{ paddingBottom: 170 }}>
        <div className="done">
          <div className="ring">
            <Icon name="link" size={30} stroke={2.2} />
          </div>
          <h1>{w.inviteReady}</h1>
          <p>{w.inviteFor(w.roleName[made.role]!)}</p>
          <p>{w.staffInviteNote}</p>
        </div>
        <div className="g">
          <div className="it">
            <span className="linkline">{made.link}</span>
          </div>
        </div>
        <p className="gl" style={{ marginTop: -10 }}>
          {w.worksUntil(when(made.expiresAt))}
        </p>
        <div className="bar col">
          <button className="pill blue" onClick={share}>
            {w.sendInTelegram}
          </button>
          <button className="pill grey" onClick={() => void copy()}>
            {copied ? w.copied : w.copyLink}
          </button>
          {copyFailed && <p className="foot red-text">{w.copyFailed}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      <PageTitle text={w.inviteStaff} />
      {error && <Notice text={error} error />}
      <div className="gl">{w.role}</div>
      <StaffRoleRows role={role} disabled={busy} onPick={setRole} />
      <p className="gl" style={{ marginTop: -10 }}>
        {role === "super_admin" ? w.superAdminWarn : w.staffInviteNote}
      </p>
      <div className="bar col">
        <button className="pill blue" disabled={busy} onClick={() => void create()}>
          {busy ? w.loading : w.createLink}
        </button>
      </div>
    </div>
  );
}

/** What the invited person sees after opening the link. */
export function StaffJoinView({
  token,
  nav,
  onJoined,
}: {
  token: string;
  nav: Nav;
  onJoined: (me: Me) => void;
}) {
  const w = t();
  const invite = useLoad(() => api<StaffInvitePreview>(`/staff-join/${token}`), [token]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (invite.error && !invite.data) return <Center title={w.notAvailable} text={invite.error} />;
  if (!invite.data) return <Loading />;
  const { state, role, currentRole } = invite.data;

  const join = async () => {
    setBusy(true);
    setError(null);
    haptic("medium");
    try {
      const res = await api<{ me: Me }>(`/staff-join/${token}`, { method: "POST" });
      hapticNotify("success");
      onJoined(res.me);
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
      setBusy(false);
      invite.reload();
    }
  };
  const blocked =
    state === "used"
      ? w.staffJoinUsed
      : state === "expired"
        ? w.staffJoinExpired
        : state === "member"
          ? w.staffJoinMember(w.roleName[currentRole ?? role]!)
          : null;

  return (
    <div className="app" style={{ paddingBottom: 170 }}>
      <div className="who">
        <div className="av big" style={{ background: ROLE_COLOUR[role] }}>
          <Icon name={ROLE_ICON[role]} size={30} />
        </div>
        <h1>{w.staffJoinTitle}</h1>
        <p>{w.staffJoinAs(w.roleName[role]!)}</p>
        <p>{w.roleNoteStaff[role]}</p>
      </div>
      {(error || blocked) && <Notice text={error ?? blocked!} error={Boolean(error) || state !== "member"} />}
      <div className="bar col">
        {state === "ok" && (
          <button className="pill blue" disabled={busy} onClick={() => void join()}>
            {busy ? w.loading : w.staffJoinButton}
          </button>
        )}
        {state === "member" ? (
          <button className="pill blue" onClick={() => nav.replace({ name: "adminHome" })}>
            {w.openAdmin}
          </button>
        ) : (
          <button className="pill grey" onClick={() => nav.replace({ name: "home" })}>
            {w.notNow}
          </button>
        )}
      </div>
    </div>
  );
}

type RecordFilter = "all" | "staff" | "shops";

function recordLine(r: RecordRow): { title: string; sub: string } {
  const w = t();
  const what = w.recordAction[r.action] ?? w.historyAction[r.action] ?? r.action;
  const who = r.actor ? (r.actor.name ?? w.someone) : w.system;
  const parts = [who, shortWhen(r.createdAt)];
  const about = [r.targetName, r.shop?.name, r.role ? (w.roleName[r.role] ?? r.role) : null]
    .filter(Boolean)
    .join(" · ");
  return {
    title: about ? `${what}: ${about}` : what,
    sub: [parts.join(" · "), r.note].filter(Boolean).join(" — "),
  };
}

export function AdminRecordView() {
  const w = t();
  const [filter, setFilter] = useState<RecordFilter>("all");
  return (
    <div className="app wide">
      <PageTitle text={w.record} />
      <p className="gl">{w.recordLead}</p>
      <div className="seg">
        {(["all", "staff", "shops"] as const).map((f) => (
          <button
            key={f}
            className={filter === f ? "s" : ""}
            aria-pressed={filter === f}
            onClick={() => {
              haptic("light");
              setFilter(f);
            }}
          >
            {w.recordFilter[f]}
          </button>
        ))}
      </div>
      <RecordList key={filter} filter={filter} />
    </div>
  );
}

/** One filter's rows. A new filter starts a new list, so its older pages never mix. */
function RecordList({ filter }: { filter: RecordFilter }) {
  const w = t();
  const list = useLoad(() => api<RecordPage>(`/admin/record?filter=${filter}`), [filter]);
  // Older pages belong to the first page they were loaded under, as on All orders.
  const [extra, setExtra] = useState<{ base: RecordPage | null; rows: RecordRow[]; next: number | null }>({
    base: null,
    rows: [],
    next: null,
  });
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const fresh = list.data !== null && extra.base === list.data;
  const more = fresh ? extra.rows : [];
  const next = fresh ? extra.next : (list.data?.nextBefore ?? null);

  const loadMore = async () => {
    if (!next || !list.data) return;
    const base = list.data;
    setLoadingMore(true);
    setMoreFailed(false);
    try {
      const page = await api<RecordPage>(`/admin/record?filter=${filter}&before=${next}`);
      setExtra({ base, rows: [...more, ...page.rows], next: page.nextBefore });
    } catch {
      hapticNotify("error");
      setMoreFailed(true);
    } finally {
      setLoadingMore(false);
    }
  };

  const rows = [...(list.data?.rows ?? []), ...more];
  return (
    <>
      {list.error && !list.data ? (
        <Failed text={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading />
      ) : rows.length === 0 ? (
        <div className="empty">{w.noRecord}</div>
      ) : (
        <div className="g nt">
          {rows.map((r) => {
            const line = recordLine(r);
            return (
              <div className="it tall" key={r.id}>
                <span>
                  {line.title}
                  <span className="sub">{line.sub}</span>
                </span>
              </div>
            );
          })}
        </div>
      )}
      {next && (
        <button
          className="cx"
          style={{ color: "var(--a-ink, var(--a))" }}
          disabled={loadingMore}
          onClick={() => void loadMore()}
        >
          {loadingMore ? w.loading : moreFailed ? w.loadMoreFailed : w.showOlder}
        </button>
      )}
    </>
  );
}

const SWITCH_LOOK: Record<string, { icon: string; colour: string }> = {
  signups: { icon: "doc", colour: "#ff9500" },
  no_licence: { icon: "people", colour: "#8e8e93" },
  signup_proof: { icon: "doc", colour: "#5856d6" },
  signup_tin: { icon: "list", colour: "#8e8e93" },
  signup_pin: { icon: "pin", colour: "#ff3b30" },
  signup_shop_photo: { icon: "camera", colour: "#32ade6" },
  signup_review: { icon: "check", colour: "#30b0c7" },
  signup_terms: { icon: "doc", colour: "#8e8e93" },
  signup_approval: { icon: "people", colour: "#ff9500" },
  signup_reapply_wait: { icon: "clock", colour: "#8e8e93" },
  ordering: { icon: "cart", colour: "#34c759" },
  opening: { icon: "shop", colour: "#2a78c0" },
  team_invites: { icon: "link", colour: "#5856d6" },
  uploads: { icon: "camera", colour: "#32ade6" },
  share_kit: { icon: "share", colour: "#ff2d55" },
  new_buyers: { icon: "bag", colour: "#af52de" },
  delivery: { icon: "truck", colour: "#ff9500" },
  products: { icon: "box", colour: "#30b0c7" },
  excel: { icon: "chart", colour: "#34c759" },
  order_alerts: { icon: "chat", colour: "#ff3b30" },
  marketplace: { icon: "globe", colour: "#2a78c0" },
  reviews: { icon: "star", colour: "#ff9500" },
  item_alerts: { icon: "bell", colour: "#ff9500" },
  follows: { icon: "star", colour: "#ff2d55" },
  verified: { icon: "check", colour: "#2a78c0" },
  ads: { icon: "megaphone", colour: "#2a78c0" },
  channels: { icon: "megaphone", colour: "#34c759" },
  foryou: { icon: "star", colour: "#34c759" },
  questions: { icon: "chat", colour: "#32ade6" },
  saved: { icon: "star", colour: "#ff2d55" },
  posts_to_items: { icon: "doc", colour: "#2a78c0" },
  group_buy: { icon: "people", colour: "#30b0c7" },
  deals: { icon: "tag", colour: "#ff3b30" },
  share_earn: { icon: "share", colour: "#34c759" },
  wholesale: { icon: "box", colour: "#ff9500" },
  sell_one: { icon: "camera", colour: "#8e8e93" },
  auctions: { icon: "gavel", colour: "#af52de" },
  photo_search: { icon: "camera", colour: "#2a78c0" },
};

/** Feature switches (step 3d-4b): super admin only. Turning one off asks first, with a note. */
export function AdminSwitchesView() {
  const w = t();
  const list = useLoad(() => api<{ switches: SwitchRow[] }>("/admin/switches"), []);
  const [asking, setAsking] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function set(key: string, on: boolean, why: string | null) {
    setBusy(true);
    setError(null);
    try {
      list.setData(
        await api<{ switches: SwitchRow[] }>(`/admin/switches/${key}`, {
          method: "PUT",
          body: { on, note: why },
        }),
      );
      hapticNotify(on ? "success" : "warning");
      setAsking(null);
      setNote("");
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;
  if (!list.data) return <Loading />;
  const askingRow = list.data.switches.find((s) => s.key === asking) ?? null;

  if (askingRow) {
    const name = w.switchName[askingRow.key] ?? askingRow.key;
    return (
      <div className="app" style={{ paddingBottom: 190 }}>
        <PageTitle text={w.turnOffQ(name)} />
        <p className="lead">{w.switchNote[askingRow.key]}</p>
        <div className="g">
          <label className="it">
            <textarea
              value={note}
              maxLength={300}
              rows={3}
              placeholder={w.switchNotePlaceholder}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        </div>
        {error && <Notice text={error} error />}
        <div className="bar col">
          <button
            className="pill red"
            disabled={busy}
            onClick={() => void set(askingRow.key, false, note.trim() || null)}
          >
            {w.turnOff}
          </button>
          <button className="pill grey" disabled={busy} onClick={() => setAsking(null)}>
            {w.cancel}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="app wide">
      <PageTitle text={w.switches} />
      <p className="lead">{w.switchesLead}</p>
      {error && <Notice text={error} error />}
      <div className="g">
        {list.data.switches.map((s) => {
          const look = SWITCH_LOOK[s.key] ?? { icon: "alert", colour: "#8e8e93" };
          return (
            <div className="it tall" key={s.key}>
              <div className="tile" style={{ background: s.on ? look.colour : "#c7c7cc" }}>
                <Icon name={look.icon} size={18} />
              </div>
              <span>
                {w.switchName[s.key] ?? s.key}
                <small className="sub">
                  {s.on
                    ? w.switchNote[s.key]
                    : [s.changedAt ? w.offSince(s.changedBy, when(s.changedAt)) : null, s.note]
                        .filter(Boolean)
                        .join(" · ")}
                </small>
              </span>
              <button
                className={`tgl${s.on ? " on" : ""}`}
                role="switch"
                aria-checked={s.on}
                aria-label={w.switchName[s.key] ?? s.key}
                disabled={busy}
                onClick={() => {
                  haptic();
                  if (s.on) {
                    setNote("");
                    setError(null);
                    setAsking(s.key);
                  } else void set(s.key, true, null);
                }}
              >
                <i />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface BroadcastList {
  counts: Record<string, number>;
  recent: Array<{
    id: number;
    text: string;
    audience: string;
    recipients: number;
    createdAt: string;
    sentBy: string | null;
  }>;
}

/** Message to shops (step 3d-4c): one message, sent by the bot to the owners chosen. */
export function AdminMessagesView() {
  const w = t();
  const list = useLoad(() => api<BroadcastList>("/admin/messages"), []);
  const [audience, setAudience] = useState<"open" | "owners" | "teams">("open");
  const [text, setText] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  async function send() {
    setBusy(true);
    try {
      list.setData(await api<BroadcastList>("/admin/messages", { method: "POST", body: { text, audience } }));
      hapticNotify("success");
      setText("");
      setNotice({ text: w.messageOnItsWay });
    } catch (err) {
      hapticNotify("error");
      setNotice({ text: errorText(err), error: true });
      list.reload();
    } finally {
      setBusy(false);
      setConfirming(false);
      // The note shows at the top of the page; bring it into view.
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;
  if (!list.data) return <Loading />;
  const n = list.data.counts[audience] ?? 0;
  const ready = text.trim().length >= 5 && n > 0;

  return (
    <div className="app wide" style={{ paddingBottom: 190 }}>
      <PageTitle text={w.messageShops} />
      <p className="lead">{w.messageShopsLead}</p>
      {notice && <Notice text={notice.text} error={notice.error} />}
      <div className="g">
        {(["open", "owners", "teams"] as const).map((a) => (
          <button
            key={a}
            className="it tall"
            aria-pressed={audience === a}
            onClick={() => {
              haptic();
              setAudience(a);
              setConfirming(false);
            }}
          >
            <span>
              {w.audienceName[a]}
              <small className="sub">{w.audienceNote[a]}</small>
            </span>
            <em>{list.data!.counts[a] ?? 0}</em>
            {audience === a ? (
              <div className="ck">
                <Icon name="check" size={20} />
              </div>
            ) : (
              <div style={{ width: 20, flex: "none" }} />
            )}
          </button>
        ))}
      </div>
      <div className="gl">{w.yourMessage}</div>
      <div className="g">
        <label className="it">
          <textarea
            value={text}
            maxLength={1000}
            rows={6}
            placeholder={w.messagePlaceholder}
            onChange={(e) => {
              setText(e.target.value);
              setConfirming(false);
            }}
          />
        </label>
      </div>
      <p className="gl" style={{ marginTop: -10, textAlign: "right" }}>
        {text.length} / 1000
      </p>

      {list.data.recent.length > 0 && (
        <>
          <div className="gl">{w.sentMessages}</div>
          <div className="g">
            {list.data.recent.map((b) => (
              <div className="it tall" key={b.id}>
                <span>
                  <span style={{ whiteSpace: "pre-line" }}>{b.text}</span>
                  <small className="sub">
                    {w.audienceName[b.audience]} · {w.sentLine(b.recipients, b.sentBy, when(b.createdAt))}
                  </small>
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="bar col">
        {confirming ? (
          <>
            <button className="pill blue" disabled={busy} onClick={() => void send()}>
              {busy ? w.loading : w.sendToNQ(n)}
            </button>
            <button className="pill grey" disabled={busy} onClick={() => setConfirming(false)}>
              {w.cancel}
            </button>
            <p>{w.sendQNote}</p>
          </>
        ) : (
          <button
            className="pill blue"
            disabled={!ready}
            onClick={() => {
              haptic("medium");
              setConfirming(true);
            }}
          >
            {w.sendToN(n)}
          </button>
        )}
      </div>
    </div>
  );
}

type Settings = Record<"cities" | "ask_reasons" | "decline_reasons" | "support_contact", string[]>;

/** Settings (step 3d-4c): the lists used across Yene Store. */
export function AdminSettingsView({ nav }: { nav: Nav }) {
  const w = t();
  const list = useLoad(() => api<Settings>("/admin/settings"), []);
  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;
  if (!list.data) return <Loading />;
  return (
    <div className="app wide">
      <PageTitle text={w.settings} />
      <p className="lead">{w.settingsLead}</p>
      <div className="g">
        {(["cities", "ask_reasons", "decline_reasons"] as const).map((k) => (
          <button key={k} className="it" onClick={() => nav.go({ name: "adminSetting", key: k })}>
            <span>{w.settingName[k]}</span>
            <em>{w.nLines(list.data![k].length)}</em>
            <Chev />
          </button>
        ))}
        <button className="it" onClick={() => nav.go({ name: "adminSetting", key: "support_contact" })}>
          <span>{w.settingName.support_contact}</span>
          <em>{list.data.support_contact[0] ? `@${list.data.support_contact[0]}` : w.notSet}</em>
          <Chev />
        </button>
      </div>
    </div>
  );
}

/** One list, one line each. Saving replaces the whole list. */
export function AdminSettingView({ settingKey, nav }: { settingKey: keyof Settings; nav: Nav }) {
  const w = t();
  const list = useLoad(() => api<Settings>("/admin/settings"), []);
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;
  if (!list.data) return <Loading />;
  const saved = list.data[settingKey].join("\n");
  const value = text ?? saved;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api<Settings>(`/admin/settings/${settingKey}`, {
        method: "PUT",
        body: { values: value.split("\n") },
      });
      hapticNotify("success");
      nav.back();
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      <PageTitle text={w.settingName[settingKey] ?? ""} />
      <p className="lead">{w.settingNote[settingKey]}</p>
      {error && <Notice text={error} error />}
      <div className="g">
        <label className="it">
          <textarea value={value} rows={14} onChange={(e) => setText(e.target.value)} />
        </label>
      </div>
      <div className="bar col">
        <button className="pill blue" disabled={busy || value === saved} onClick={() => void save()}>
          {busy ? w.loading : w.save}
        </button>
      </div>
    </div>
  );
}

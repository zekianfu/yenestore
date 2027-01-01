import { useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import {
  api,
  ApiError,
  type InviteLink,
  type InvitePreview,
  type Me,
  type Team,
  type TeamRole,
} from "../lib/api";
import { t } from "../lib/i18n";
import { useLoad, when } from "../lib/load";
import { haptic, hapticNotify, openTelegram } from "../lib/telegram";
import { Center, Chev, Failed, Loading, Notice, PageTitle } from "./common";
import { initials } from "../lib/initials";
import { accentFor, textAccent, tint } from "../lib/colour";
import { useTheme } from "../lib/theme";

const ROLE_COLOUR: Record<string, string> = { owner: "#ff9500", manager: "#5856d6", staff: "#34c759" };

/** Team (plan step 2d): the owner's list of people and waiting invites. */
export function TeamView({ code, nav }: { code: string; me: Me; nav: Nav }) {
  const w = t();
  const team = useLoad(() => api<Team>(`/manage/${code}/team`), [code]);
  const [error, setError] = useState<string | null>(null);
  if (team.error && !team.data) return <Failed text={team.error} retry={team.reload} />;
  if (!team.data) return <Loading />;
  const { members, invites, maxMembers } = team.data;
  const full = members.length + invites.length >= maxMembers;

  const cancel = async (id: number) => {
    setError(null);
    haptic();
    try {
      team.setData(await api<Team>(`/manage/${code}/team/invites/${id}`, { method: "DELETE" }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      team.reload();
    }
  };

  return (
    <div className="app">
      <PageTitle text={w.team} />
      {error && <Notice text={error} error />}

      <div className="gl" style={{ marginTop: 12 }}>
        {w.people}
      </div>
      <div className="g">
        {members.map((m) =>
          m.role === "owner" ? (
            <div className="it" key={m.userId}>
              <div className="tile av" style={{ background: ROLE_COLOUR.owner }}>
                {initials(m.name)}
              </div>
              <span>{m.name}</span>
              <em>{w.roleWord.owner}</em>
            </div>
          ) : (
            <button
              className="it"
              key={m.userId}
              onClick={() => nav.go({ name: "manageMember", code, userId: m.userId })}
            >
              <div className="tile av" style={{ background: ROLE_COLOUR[m.role] }}>
                {initials(m.name)}
              </div>
              <span>{m.name}</span>
              <em>{w.roleWord[m.role]}</em>
              <Chev />
            </button>
          ),
        )}
      </div>
      <p className="gl" style={{ marginTop: -10 }}>
        {w.teamNote}
      </p>

      {invites.length > 0 && (
        <>
          <div className="gl">{w.waitingToJoin}</div>
          <div className="g">
            {invites.map((i) => (
              <div className="it tall" key={i.id}>
                <div className="tile" style={{ background: "#8e8e93" }}>
                  <Icon name="link" size={17} />
                </div>
                <span>
                  {w.inviteFor(w.roleWord[i.role]!)}
                  <small className="sub">{w.worksUntil(when(i.expiresAt))}</small>
                </span>
                <button className="lnk red" onClick={() => void cancel(i.id)}>
                  {w.cancelInvite}
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {!full && (
        <div className="g">
          <button className="it" onClick={() => nav.go({ name: "manageInvite", code })}>
            <div className="tile" style={{ background: "var(--a)" }}>
              <Icon name="plus" size={18} />
            </div>
            <span style={{ color: "var(--a-ink, var(--a))" }}>{w.inviteSomeone}</span>
          </button>
        </div>
      )}
    </div>
  );
}

function RoleRows({
  role,
  disabled,
  onPick,
}: {
  role: TeamRole;
  disabled?: boolean;
  onPick: (r: TeamRole) => void;
}) {
  const w = t();
  return (
    <div className="g">
      {(["manager", "staff"] as const).map((r) => (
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
            <Icon name={r === "manager" ? "box" : "list"} size={17} />
          </div>
          <span>
            {w.roleWord[r]}
            <small className="sub">{w.roleNote[r]}</small>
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

/** Invite someone: pick a role, get a single-use link, send it in Telegram. */
export function InviteView({ code, me }: { code: string; me: Me }) {
  const w = t();
  const [role, setRole] = useState<TeamRole>("staff");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<InviteLink | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const shopName = me.shops.find((s) => s.code === code)?.name ?? "";

  const create = async () => {
    setBusy(true);
    setError(null);
    haptic("medium");
    try {
      setMade(await api<InviteLink>(`/manage/${code}/team/invites`, { body: { role } }));
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (made) {
    const share = () =>
      openTelegram(
        `https://t.me/share/url?url=${encodeURIComponent(made.link)}&text=${encodeURIComponent(w.inviteShareText(shopName))}`,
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
          <p>{w.inviteFor(w.roleWord[made.role]!)}</p>
          <p>{w.inviteReadyNote}</p>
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
      <PageTitle text={w.inviteSomeone} />
      {error && <Notice text={error} error />}
      <div className="gl">{w.role}</div>
      <RoleRows role={role} disabled={busy} onPick={setRole} />
      <p className="gl" style={{ marginTop: -10 }}>
        {w.inviteReadyNote}
      </p>
      <div className="bar col">
        <button className="pill blue" disabled={busy} onClick={() => void create()}>
          {busy ? w.loading : w.createLink}
        </button>
      </div>
    </div>
  );
}

/** One person on the team: change their role, or remove them. */
export function MemberView({ code, userId, nav }: { code: string; userId: number; nav: Nav }) {
  const w = t();
  const team = useLoad(() => api<Team>(`/manage/${code}/team`), [code]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [confirming, setConfirming] = useState(false);
  if (team.error && !team.data) return <Failed text={team.error} retry={team.reload} />;
  if (!team.data) return <Loading />;
  const m = team.data.members.find((x) => x.userId === userId);
  if (!m || m.role === "owner") return <Center title={w.notAvailable} />;

  const run = async (req: () => Promise<Team>, done?: string) => {
    setBusy(true);
    setNotice(null);
    try {
      team.setData(await req());
      hapticNotify("success");
      if (done) setNotice({ text: done });
    } catch (err) {
      hapticNotify("error");
      setNotice({ text: err instanceof ApiError ? err.message : String(err), error: true });
    } finally {
      setBusy(false);
    }
  };
  const pick = (role: TeamRole) => {
    if (role === m.role) return;
    void run(
      () => api<Team>(`/manage/${code}/team/members/${userId}`, { method: "PUT", body: { role } }),
      w.roleSaved,
    );
  };
  const remove = async () => {
    setBusy(true);
    try {
      await api<Team>(`/manage/${code}/team/members/${userId}`, { method: "DELETE" });
      hapticNotify("success");
      nav.back();
    } catch (err) {
      hapticNotify("error");
      setNotice({ text: err instanceof ApiError ? err.message : String(err), error: true });
      setBusy(false);
    }
  };

  return (
    <div className="app">
      <div className="who">
        <div className="av big" style={{ background: ROLE_COLOUR[m.role] }}>
          {initials(m.name)}
        </div>
        <h1>{m.name}</h1>
        <p>
          {m.username ? `@${m.username} · ` : ""}
          {w.joined(when(m.joinedAt))}
        </p>
      </div>
      {notice && <Notice text={notice.text} error={notice.error} />}
      <div className="gl">{w.role}</div>
      <RoleRows role={m.role} disabled={busy} onPick={pick} />

      {confirming ? (
        <>
          <p className="gl">{w.removeConfirm(m.name)}</p>
          <div className="g nt">
            <button className="it" disabled={busy} onClick={() => void remove()}>
              <span style={{ color: "var(--red)" }}>{w.remove}</span>
            </button>
            <button className="it" disabled={busy} onClick={() => setConfirming(false)}>
              <span>{w.keepOnTeam}</span>
            </button>
          </div>
        </>
      ) : (
        <button className="cx" disabled={busy} onClick={() => setConfirming(true)}>
          {w.removeFromTeam}
        </button>
      )}
    </div>
  );
}

/** What the invited person sees after opening the join link. */
export function JoinView({
  token,
  nav,
  onJoined,
}: {
  token: string;
  nav: Nav;
  onJoined: (me: Me, code: string) => void;
}) {
  const w = t();
  const invite = useLoad(() => api<InvitePreview>(`/join/${token}`), [token]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const theme = useTheme();
  if (invite.error && !invite.data) return <Center title={w.notAvailable} text={invite.error} />;
  if (!invite.data) return <Loading />;
  const { state, role, shop } = invite.data;

  const join = async () => {
    setBusy(true);
    setError(null);
    haptic("medium");
    try {
      const res = await api<{ code: string; me: Me }>(`/join/${token}`, { method: "POST" });
      hapticNotify("success");
      onJoined(res.me, res.code);
    } catch (err) {
      hapticNotify("error");
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
      invite.reload();
    }
  };

  const blocked =
    state === "used"
      ? w.joinUsed
      : state === "expired"
        ? w.joinExpired
        : state === "closed"
          ? w.joinClosed
          : state === "member"
            ? w.joinMember
            : null;

  return (
    <div
      className="app"
      style={{
        paddingBottom: 170,
        ["--a" as string]: accentFor(shop.accentColor, theme),
        ["--a-ink" as string]: textAccent(shop.accentColor, theme),
        ["--at" as string]: tint(accentFor(shop.accentColor, theme), theme),
      }}
    >
      <div className="who">
        {/* The shop's picture as a circle, like the shop home and the owner pages. */}
        <div className={`logo xl${shop.logoUrl ? " pic" : ""}`}>
          {shop.logoUrl ? <img src={shop.logoUrl} alt="" /> : initials(shop.name)}
        </div>
        <h1>{w.joinTitle(shop.name)}</h1>
        <p>{w.joinAs(w.roleWord[role]!)}</p>
        <p>{w.roleNote[role]}</p>
      </div>
      {(error || blocked) && <Notice text={error ?? blocked!} error={Boolean(error) || state !== "member"} />}
      <div className="bar col">
        {state === "ok" && (
          <button className="pill blue" disabled={busy} onClick={() => void join()}>
            {busy ? w.loading : w.joinButton}
          </button>
        )}
        {state === "member" ? (
          <button className="pill blue" onClick={() => nav.replace({ name: "manageHome", code: shop.code })}>
            {w.openManage}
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

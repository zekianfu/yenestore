import { useRef, useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import {
  api,
  offFeatures,
  type FollowPrefs,
  type FollowState,
  type FollowingShop,
  type OwnerFollowers,
} from "../lib/api";
import { dateLocale, t } from "../lib/i18n";
import { tc } from "../lib/i18n-channels";
import { tp } from "../lib/i18n-page";
import { amount } from "../lib/money";
import { copyText } from "../lib/telebirr";
import { initials } from "../lib/initials";
import type { FollowHandle } from "../lib/follow";
import { useLoad } from "../lib/load";
import { uploadPostPhoto } from "../lib/photo";
import { askToMessage, haptic, hapticNotify } from "../lib/telegram";
import { Toggle } from "./BillingViews";
import { ChannelRows } from "./ChannelViews";
import { usePostPlaces } from "../lib/channels";
import { Chev, Failed, Loading, Notice, PageTitle } from "./common";
import { useLeaveGuard } from "../lib/leave-guard";

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** "2 Jan", Addis Ababa time. */
const dayShort = (iso: string) =>
  new Date(iso).toLocaleDateString(dateLocale(), {
    timeZone: "Africa/Addis_Ababa",
    day: "numeric",
    month: "short",
  });

// ── F1 + F2: the shop page's Follow button and its sheet ───────

/** "+ Follow" beside the shop's name; "✓ Following" opens the sheet. Never shown to the shop's team. */
export function FollowPill({ f, shopName }: { f: FollowHandle; shopName: string }) {
  const w = t();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const s = f.state;
  if (!s || !s.canFollow) return null;
  // Switched off: nobody can start following, but a follower can still open the sheet to unfollow.
  if (!f.on && !s.following) return null;

  const follow = async () => {
    haptic();
    setBusy(true);
    f.setError(null);
    // The first time, Telegram asks whether Yene Store may message them; following works either way.
    void askToMessage();
    try {
      f.set(await api<FollowState>(`/shops/${encodeURIComponent(f.code)}/follow`, { method: "POST" }));
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      f.setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {s.following ? (
        <button className="fpill on" onClick={() => setOpen(true)}>
          <Icon name="check" size={15} stroke={2.6} />
          {w.followingState}
        </button>
      ) : (
        <button className="fpill" disabled={busy} onClick={() => void follow()}>
          <Icon name="plus" size={15} stroke={2.6} />
          {w.followWord}
        </button>
      )}
      {open && <FollowSheet f={f} shopName={shopName} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The shop's gift for following: shown to a follower until they have used it. */
export function FollowGift({ f }: { f: FollowHandle }) {
  const w = tc();
  const [copied, setCopied] = useState(false);
  const g = f.state?.following ? f.state.gift : null;
  if (!g) return null;
  const off = g.percent ? tp().offPercent(g.percent) : tp().offAmount(amount(g.amountSantim ?? 0));
  return (
    <div className="g gift">
      <div className="it tall">
        <span>
          {w.giftFor}
          <small className="sub">
            {[w.giftOff(off), g.minSantim ? tp().forOrders(amount(g.minSantim)) : null]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </span>
        <button
          className="lnk dcode"
          aria-label={`${w.copyCode}: ${g.code}`}
          onClick={() => void copyText(g.code).then((ok) => ok && (haptic(), setCopied(true)))}
        >
          {copied ? w.copied : g.code}
        </button>
      </div>
    </div>
  );
}

function FollowSheet({ f, shopName, onClose }: { f: FollowHandle; shopName: string; onClose: () => void }) {
  const w = t();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const s = f.state!;
  const prefs: FollowPrefs = s.prefs ?? { newItems: true, discounts: true, reopen: true, posts: true };
  const path = `/shops/${encodeURIComponent(f.code)}/follow`;

  const send = async (method: "PATCH" | "DELETE", body?: object) => {
    setBusy(true);
    setError(null);
    try {
      const next = await api<FollowState>(path, { method, body });
      f.set(next);
      if (method === "DELETE") {
        hapticNotify("success");
        onClose();
      }
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const rows: [keyof FollowPrefs, string][] = [
    ["newItems", w.followNewItems],
    ["discounts", w.followDiscounts],
    ["reopen", w.followReopen],
    ["posts", w.followPosts],
  ];

  return (
    <div className="sheet-bg" onClick={onClose}>
      <div
        className="sheet follow-sheet"
        role="dialog"
        aria-label={shopName}
        onClick={(e) => e.stopPropagation()}
      >
        <i className="grab" />
        <h2>
          {shopName}
          <small>{w.atMostOneADay}</small>
        </h2>
        {error && <Notice text={error} error />}
        {!f.on && <Notice text={w.followsOff} />}
        <div className="gl">{w.tellMeAbout}</div>
        <div className="g nt">
          {rows.map(([k, label]) => (
            <div className="it" key={k}>
              <span>{label}</span>
              <Toggle
                on={prefs[k]}
                label={label}
                disabled={busy || !f.on}
                onChange={(on) => void send("PATCH", { [k]: on })}
              />
            </div>
          ))}
        </div>
        <div className="g">
          {f.on && (
            <button
              className="it"
              disabled={busy}
              onClick={() => void send("PATCH", { mute: s.mutedUntil ? "off" : "week" })}
            >
              <span>
                {s.mutedUntil ? w.unmute : w.muteWeek}
                {s.mutedUntil && <small className="sub">{w.mutedUntil(dayShort(s.mutedUntil))}</small>}
              </span>
              {!s.mutedUntil && <Chev />}
            </button>
          )}
          <button className="it" disabled={busy} onClick={() => void send("DELETE")}>
            <span style={{ color: "var(--red)" }}>{w.unfollow}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

// ── F3: ☰ → Following ─────────────────────────────────────────

function ShopDot({ s }: { s: FollowingShop }) {
  return s.logo ? (
    <img className="lg pic" src={s.logo} alt="" style={{ width: 40, height: 40 }} />
  ) : (
    <div className="lg grad" style={{ width: 40, height: 40, fontSize: 15 }}>
      {initials(s.name)}
    </div>
  );
}

export function FollowingView({ nav }: { nav: Nav }) {
  const w = t();
  const list = useLoad(async () => {
    const [d, off] = await Promise.all([api<{ shops: FollowingShop[] }>("/me/following"), offFeatures()]);
    return { shops: d.shops, on: !off.has("follows") };
  }, []);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const d = list.data;
  // A closed shop has no page, so it is unfollowed from here.
  const unfollowClosed = async (code: string) => {
    setBusy(code);
    setError(null);
    try {
      await api(`/shops/${encodeURIComponent(code)}/follow`, { method: "DELETE" });
      list.setData((x) => (x ? { ...x, shops: x.shops.filter((s) => s.code !== code) } : x));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="app">
      <PageTitle text={w.followingWord} />
      {list.error ? (
        <Failed text={list.error} retry={list.reload} />
      ) : !d ? (
        <Loading />
      ) : (
        <>
          {!d.on && <Notice text={w.followsOff} />}
          {error && <Notice text={error} error />}
          {d.shops.length === 0 ? (
            <p className="empty">{w.noFollowingYet}</p>
          ) : (
            <>
              <div className="gl">{w.nShops(d.shops.length)}</div>
              <div className="g nt">
                {d.shops.map((s) => {
                  const news = [
                    s.newItems > 0 ? w.nNewItems(s.newItems) : null,
                    s.discounts > 0 ? w.nDiscounts(s.discounts) : null,
                  ].filter(Boolean);
                  if (s.closed)
                    return (
                      <div key={s.code} className="sl">
                        <ShopDot s={s} />
                        <div className="m">
                          <div className="n">{s.name}</div>
                          <div className="v">{w.shopClosedWord}</div>
                        </div>
                        <button
                          className="row-act"
                          style={{ color: "var(--red)" }}
                          disabled={busy === s.code}
                          onClick={() => void unfollowClosed(s.code)}
                        >
                          {w.unfollow}
                        </button>
                      </div>
                    );
                  const sub = s.paused
                    ? s.pausedUntil
                      ? w.closedBreakUntil(dayShort(s.pausedUntil))
                      : w.closedBreak
                    : s.mutedUntil
                      ? w.mutedUntil(dayShort(s.mutedUntil))
                      : news.length
                        ? news.join(" · ")
                        : s.post
                          ? w.postedSay(s.post)
                          : null;
                  const count = s.paused || s.mutedUntil ? 0 : s.newItems + s.discounts + (s.post ? 1 : 0);
                  return (
                    <button
                      key={s.code}
                      className="sl"
                      onClick={() => {
                        haptic();
                        nav.go({ name: "shop", code: s.code });
                      }}
                    >
                      <ShopDot s={s} />
                      <div className="m">
                        <div className="n">{s.name}</div>
                        {sub && <div className="v">{sub}</div>}
                      </div>
                      {count > 0 && <span className="cnt">{count > 99 ? "99+" : count}</span>}
                      <Chev />
                    </button>
                  );
                })}
              </div>
              <p className="gl" style={{ marginTop: -10 }}>
                {w.followingNote}
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}

// ── F4: the owner's "Post to followers" ───────────────────────

const POST_MAX = 500;

export function PostView({ code, isOwner, nav }: { code: string; isOwner: boolean; nav: Nav }) {
  const w = t();
  const page = useLoad(() => api<OwnerFollowers>(`/manage/${code}/followers`), [code]);
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<{ key: string; preview: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  // The shop's own channels and groups can get the same post (ChannelViews.tsx).
  const places = usePostPlaces(code, true);
  const [picked, setPicked] = useState<number[]>([]);
  const [wantFollowers, setWantFollowers] = useState(true);
  const [sent, setSent] = useState<string | null>(null);
  useLeaveGuard(!busy && (text.trim() !== "" || photo !== null));

  const d = page.data;
  if (page.error && !d) return <Failed text={page.error} retry={page.reload} />;
  if (!d) return <Loading />;

  const pick = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    setUploading(true);
    setError(null);
    try {
      setPhoto(await uploadPostPhoto(code, f));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setUploading(false);
    }
  };

  // Nobody to reach right now: they already had today's message from the shop, or turned posts off.
  const canPost = d.on && !d.postedToday && d.reaches > 0;
  const open = canPost || places.length > 0;
  const toFollowers = canPost && wantFollowers;
  const to = picked.filter((id) => places.some((c) => c.id === id));

  const send = async () => {
    if (text.trim().length < 2) return setError(w.postTooShort);
    setBusy(true);
    setError(null);
    setSent(null);
    try {
      const r = await api<{ channels?: number }>(`/manage/${code}/posts`, {
        method: "POST",
        body: {
          text: text.trim(),
          photo: photo?.key ?? null,
          ...(to.length ? { followers: toFollowers, channels: to } : {}),
        },
      });
      hapticNotify("success");
      setText("");
      setPhoto(null);
      setPicked([]);
      setSent(to.length === 0 ? null : r.channels ? tc().sentOnWay : tc().alreadyPosted);
      page.reload();
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const limited = d.reach !== null && d.followers > d.reach;
  // Nobody to reach right now: they already had today's message from the shop, or turned posts off.

  return (
    <div className="app" style={{ paddingBottom: open ? 120 : 24 }}>
      <PageTitle text={w.postToFollowers} />
      {error && <Notice text={error} error />}
      {!d.on && <Notice text={w.followsOff} />}
      {sent && <Notice text={sent} />}

      <div className="stats two">
        <div>
          <b>{d.followers.toLocaleString("en-US")}</b>
          <small>{d.followers === 1 ? w.followerWord : w.followersWord}</small>
        </div>
        <div>
          <b>{d.reach === null ? "∞" : d.reach.toLocaleString("en-US")}</b>
          <small>{d.reach === null ? w.everyFollower : w.planReaches}</small>
        </div>
      </div>

      {d.postedToday ? (
        <>
          <div className="gl">{w.postedTodayTitle}</div>
          <div className="g nt">
            <div className="it tall">
              <span style={{ whiteSpace: "pre-wrap" }}>
                {d.postedToday.text}
                <small className="sub">{w.postedReached(d.postedToday.reached)}</small>
              </span>
            </div>
          </div>
          <p className="gl" style={{ marginTop: -10 }}>
            {w.postAgainTomorrow}
          </p>
        </>
      ) : d.followers === 0 ? (
        <p className="empty">{w.noFollowersYet}</p>
      ) : (
        d.on && d.reaches === 0 && <p className="empty">{w.nobodyToReachToday}</p>
      )}
      {open && (
        <>
          <div className="g post-box">
            <textarea
              rows={5}
              maxLength={POST_MAX}
              value={text}
              placeholder={w.postPlaceholder}
              onChange={(e) => setText(e.target.value)}
            />
            <div className="cnt-l">
              {text.length} / {POST_MAX}
            </div>
          </div>
          {photo ? (
            <div className="post-photo">
              <img src={photo.preview} alt="" />
              <button className="linkb" onClick={() => setPhoto(null)}>
                {w.removePhoto}
              </button>
            </div>
          ) : (
            <button className="addph" disabled={uploading} onClick={() => file.current?.click()}>
              <Icon name="camera" size={18} />
              {uploading ? w.loading : w.addPhoto}
            </button>
          )}
          <input
            ref={file}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(e) => {
              void pick(e.target.files);
              e.target.value = "";
            }}
          />
          {places.length > 0 && (
            <>
              <div className="gl">{tc().sendTo}</div>
              <div className="g nt">
                <div className="it tall">
                  <div className="tile cav" style={{ background: "#ff2d55" }}>
                    <Icon name="people" size={20} />
                  </div>
                  <span>
                    {tc().followers}
                    <small className="sub">
                      {canPost || d.followers === 0 ? tc().nPeople(d.reaches) : tc().notToday}
                    </small>
                  </span>
                  <Toggle
                    on={toFollowers}
                    label={tc().followers}
                    disabled={!canPost}
                    onChange={setWantFollowers}
                  />
                </div>
                <ChannelRows channels={places} picked={to} onPick={setPicked} />
              </div>
            </>
          )}
          {limited && canPost && (
            <div className="g">
              <div className="it tall">
                <div className="tile" style={{ background: "#ff9500" }}>
                  <Icon name="people" size={18} />
                </div>
                <span>
                  {w.reachEveryFollower}
                  <small className="sub">{w.reachNote(d.reach!, d.followers)}</small>
                </span>
                {isOwner && (
                  <button className="row-act" onClick={() => nav.go({ name: "manageBilling", code })}>
                    {w.plansWord}
                  </button>
                )}
              </div>
            </div>
          )}
          {toFollowers && (
            <p className="gl" style={{ marginTop: -6 }}>
              {d.reach === null ? w.postRulesAll : w.postRules(d.reaches)}
            </p>
          )}
          <div className="bar">
            <button
              className="pill blue"
              disabled={busy || uploading || (!toFollowers && to.length === 0)}
              onClick={() => void send()}
            >
              {busy
                ? w.loading
                : to.length
                  ? tc().send(toFollowers, to.length, places.find((c) => c.id === to[0])?.kind === "group")
                  : toFollowers
                    ? w.sendToFollowers(d.reaches)
                    : tc().chooseWhere}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

import { useRef, useState, type ReactNode } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { YeneMark } from "../components/YeneMark";
import {
  api,
  type Channel,
  type ChannelPost,
  type ChannelPosts,
  type ChannelsPage,
  type Me,
} from "../lib/api";
import { dateLocale, t } from "../lib/i18n";
import { tc, tcIn } from "../lib/i18n-channels";
import { amount } from "../lib/money";
import { channelSays, many } from "../lib/channels";
import { initials } from "../lib/initials";
import { allowLeave, useLeaveGuard } from "../lib/leave-guard";
import { useLoad, useRefresh } from "../lib/load";
import { uploadPostPhoto } from "../lib/photo";
import { haptic, hapticNotify, openTelegram } from "../lib/telegram";
import { Chev, Failed, Loading, Notice, PageTitle } from "./common";
import { Switch } from "./DeliveryView";
import { Ask, Seg } from "./MoneyParts";
import { ChannelReads, OlderPosts } from "./PostViews";

/**
 * "Channel and groups" (1 Jan 2027, design-renders-2027-01-01-channel): the shop's own Telegram
 * channels and groups. The owner connects one once, chooses what is posted by itself, and sees
 * what each post brought. Managers can post and look.
 */

const words = (e: unknown) => (e instanceof Error ? e.message : t().errSomething);
const day = (iso: string) =>
  new Date(iso).toLocaleDateString(dateLocale(), {
    timeZone: "Africa/Addis_Ababa",
    day: "numeric",
    month: "short",
  });
const useChannels = (code: string) => useLoad(() => api<ChannelsPage>(`/manage/${code}/channels`), [code]);

export function ChannelDot({ c }: { c: Pick<Channel, "title" | "kind"> }) {
  return (
    <div className="tile cav" style={{ background: c.kind === "channel" ? "#2a78c0" : "#5856d6" }}>
      {initials(c.title)}
    </div>
  );
}

/** A post as it looks in Telegram. */
export function PostPreview({
  photo,
  children,
  button,
}: {
  photo?: string | null;
  children: ReactNode;
  button: string;
}) {
  return (
    <div className="tg-pv">
      <div className="tg-bub">
        {photo && <img src={photo} alt="" />}
        <div className="tx">{children}</div>
      </div>
      <div className="tg-kb">{button}</div>
    </div>
  );
}

// ── Connecting ───────────────────────────────────────────────

type Kind = Channel["kind"];
type Connecting = { id: number; url: string; kind: Kind };
type Result = "connected" | "taken" | "rights" | "limit" | "plan";

/** Opens Telegram's own screen for choosing the channel, then waits to hear how it went. */
function useConnect(code: string, onDone: (channelId: number | null) => void) {
  const [waiting, setWaiting] = useState<Connecting | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const since = useRef(0);
  const start = async (kind: Kind, invite = false) => {
    setBusy(true);
    setError(null);
    haptic();
    try {
      const c = await api<{ id: number; url: string }>(`/manage/${code}/channels/connect`, {
        body: { kind, invite },
      });
      since.current = Date.now();
      setWaiting({ ...c, kind });
      openTelegram(c.url);
    } catch (e) {
      hapticNotify("error");
      setError(words(e));
    } finally {
      setBusy(false);
    }
  };
  const look = () => {
    if (!waiting) return;
    if (Date.now() - since.current > 30 * 60_000) {
      setWaiting(null);
      return setError(tc().tooLate);
    }
    void api<{ result: Result | null; channelId: number | null }>(
      `/manage/${code}/channels/connect/${waiting.id}`,
    ).then(
      (r) => {
        if (r.result === null) return;
        if (r.result === "connected") {
          hapticNotify("success");
          setWaiting(null);
          setError(null);
          return onDone(r.channelId);
        }
        setError(tc().said[r.result]);
        // Giving the right to post now still connects it, so the page keeps waiting.
        if (r.result !== "rights") setWaiting(null);
      },
      () => undefined, // A missed look is tried again in a moment.
    );
  };
  useRefresh(look, 2500);
  return { waiting, busy, error, start, stop: () => (setWaiting(null), setError(null)) };
}

function ConnectBox({ c }: { c: ReturnType<typeof useConnect> }) {
  const w = tc();
  return (
    <>
      {c.error && <Notice text={c.error} error />}
      {c.waiting && (
        <div className="g">
          <div className="it tall">
            <span>{w.waiting(c.waiting.kind === "group")}</span>
          </div>
          <button className="it" onClick={() => openTelegram(c.waiting!.url)}>
            <span className="a-ink">{w.openTelegram}</span>
          </button>
          <button className="it" onClick={c.stop}>
            <span>{w.cancel}</span>
          </button>
        </div>
      )}
    </>
  );
}

// ── The list ─────────────────────────────────────────────────

export function ChannelsView({ code, nav }: { code: string; nav: Nav }) {
  const w = tc();
  const page = useChannels(code);
  const [adding, setAdding] = useState(false);
  const connect = useConnect(code, () => {
    setAdding(false);
    page.reload();
  });
  const d = page.data;
  if (page.error && !d) return <Failed text={page.error} retry={page.reload} />;
  if (!d) return <Loading />;
  const can = d.canChange && d.on && d.allowed;
  const first = d.channels.length === 0;
  const lost = d.channels.filter((c) => !c.canPost);
  const next = d.channels.find((c) => c.canPost && !c.followPost);
  const rows = (
    <div className="g">
      {(["channel", "group"] as const).map((kind) => (
        <button
          key={kind}
          className="it tall"
          disabled={connect.busy}
          onClick={() => void connect.start(kind)}
        >
          <div className="tile" style={{ background: kind === "channel" ? "#2a78c0" : "#5856d6" }}>
            <Icon name={kind === "channel" ? "megaphone" : "people"} size={18} />
          </div>
          <span>
            {kind === "channel" ? w.connectChannel : w.connectGroup}
            <small className="sub">{kind === "channel" ? w.connectChannelSub : w.connectGroupSub}</small>
          </span>
          <Chev />
        </button>
      ))}
    </div>
  );
  return (
    <div className="app own">
      <PageTitle text={w.title} />
      {!d.on && <Notice text={w.off} />}
      {first && (
        <div className="ch-hero">
          <YeneMark size={64} />
          <h3>{w.hero}</h3>
          <p>{w.heroSay}</p>
        </div>
      )}
      {d.on && !d.allowed && (
        <>
          <Notice text={first ? w.planTitle : w.planPaused} />
          {d.canChange && (
            <div className="g">
              <button className="it" onClick={() => nav.go({ name: "manageBilling", code })}>
                <span className="a-ink">{w.seePlans}</span>
                <Chev />
              </button>
            </div>
          )}
        </>
      )}
      {lost.map((c) => (
        <Notice key={c.id} text={w.lost(c.title)} error />
      ))}
      <ConnectBox c={connect} />
      {!first && (
        <>
          <div className="gl">{w.connected}</div>
          <div className="g">
            {d.channels.map((c) => (
              <div key={c.id} className="it tall ch-row">
                <button
                  className="ch-open"
                  onClick={() => nav.go({ name: "manageChannel", code, id: c.id })}
                  aria-label={c.title}
                >
                  <ChannelDot c={c} />
                  <span>
                    {c.title}
                    <small className={`sub${c.canPost ? "" : " red-text"}`}>
                      {c.canPost ? channelSays(c) : w.cantPost}
                    </small>
                  </span>
                </button>
                {!c.canPost && can ? (
                  <button className="lnk" disabled={connect.busy} onClick={() => void connect.start(c.kind)}>
                    {w.fix}
                  </button>
                ) : (
                  <Chev />
                )}
              </div>
            ))}
          </div>
          {lost.length > 0 && <p className="foot">{w.lostNote}</p>}
        </>
      )}
      {first && can && !connect.waiting && rows}
      {!first &&
        can &&
        d.channels.length < d.max &&
        !connect.waiting &&
        (adding ? (
          rows
        ) : (
          <div className="g">
            <button className="it" onClick={() => setAdding(true)}>
              <div className="tile" style={{ background: "#8e8e93" }}>
                <Icon name="plus" size={18} />
              </div>
              <span>{w.another}</span>
              <Chev />
            </button>
          </div>
        ))}
      {d.on && d.allowed && next && (
        <>
          <div className="gl">{w.nextStep}</div>
          <div className="g">
            <button
              className="it tall"
              onClick={() => nav.go({ name: "manageChannelFollow", code, id: next.id })}
            >
              <div className="tile" style={{ background: "#ff9500" }}>
                <Icon name="star" size={18} />
              </div>
              <span>
                {w.followPost}
                <small className="sub">{w.followPostSub}</small>
              </span>
              <Chev />
            </button>
          </div>
        </>
      )}
      {!first && (
        <div className="g">
          <button className="it" onClick={() => nav.go({ name: "manageChannelPosts", code })}>
            <div className="tile" style={{ background: "#34c759" }}>
              <Icon name="chart" size={18} />
            </div>
            <span>{w.allPosts}</span>
            <Chev />
          </button>
        </div>
      )}
      <OlderPosts code={code} nav={nav} />
      {!d.canChange && <p className="foot">{w.ownerConnects}</p>}
      {first && <p className="foot">{w.privacy}</p>}
    </div>
  );
}

// ── One channel ──────────────────────────────────────────────

const HOURS = Array.from({ length: 25 }, (_, h) => h);
const clock = (h: number) => `${String(h).padStart(2, "0")}:00`;

export function ChannelView({ code, id, nav }: { code: string; id: number; nav: Nav }) {
  const w = tc();
  const page = useChannels(code);
  const connect = useConnect(code, () => page.reload());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const d = page.data;
  if (page.error && !d) return <Failed text={page.error} retry={page.reload} />;
  if (!d) return <Loading />;
  const c = d.channels.find((x) => x.id === id);
  if (!c) return <Failed text={t().notFound} retry={page.reload} />;
  const usable = d.on && d.allowed;
  const locked = busy || !d.canChange;

  const change = async (patch: Partial<Channel>) => {
    const before = d;
    setBusy(true);
    setError(null);
    page.setData({ ...d, channels: d.channels.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
    try {
      await api(`/manage/${code}/channels/${id}`, { method: "PATCH", body: patch });
    } catch (e) {
      hapticNotify("error");
      page.setData(before);
      setError(words(e));
    } finally {
      setBusy(false);
    }
  };
  const disconnect = async () => {
    setBusy(true);
    try {
      await api(`/manage/${code}/channels/${id}`, { method: "DELETE" });
      hapticNotify("success");
      nav.back();
    } catch (e) {
      hapticNotify("error");
      setError(words(e));
      setAsking(false);
      setBusy(false);
    }
  };
  const flag = (
    key: "newItems" | "discounts" | "reopen" | "soldOut" | "askFirst",
    label: string,
    sub: string,
  ) => (
    <div className="it tall">
      <span>
        {label}
        <small className="sub">{sub}</small>
      </span>
      <Switch
        on={c[key]}
        label={label}
        // What is on can always be switched off.
        disabled={locked || (!usable && !c[key] && key !== "askFirst")}
        onChange={(on) => void change({ [key]: on })}
      />
    </div>
  );
  const pick = (
    key: "maxPerDay" | "fromHour" | "toHour",
    label: string,
    options: number[],
    say: (n: number) => string,
  ) => (
    <label className="it">
      <span>{label}</span>
      <select
        className="ltr"
        aria-label={label}
        value={c[key]}
        disabled={locked}
        onChange={(e) => void change({ [key]: Number(e.target.value) })}
      >
        {options.map((n) => (
          <option key={n} value={n}>
            {say(n)}
          </option>
        ))}
      </select>
      <Chev />
    </label>
  );
  return (
    <div className="app own">
      <PageTitle text={c.title} />
      {error && <Notice text={error} error />}
      {!d.on && <Notice text={w.off} />}
      {d.on && !d.allowed && <Notice text={w.planPaused} />}
      {!c.canPost && <Notice text={w.lost(c.title)} error />}
      <ConnectBox c={connect} />
      {!c.canPost && d.canChange && usable && !connect.waiting && (
        <div className="g">
          <button className="it" disabled={connect.busy} onClick={() => void connect.start(c.kind)}>
            <span className="a-ink">{w.fix}</span>
            <Chev />
          </button>
        </div>
      )}
      {c.kind === "channel" && <ChannelReads c={c} locked={locked} change={(p) => void change(p)} />}
      <OlderPosts code={code} nav={nav} />
      <div className="gl">{w.byItself}</div>
      <div className="g">
        {flag("newItems", w.newItems, w.newItemsSub)}
        {flag("discounts", w.discounts, w.discountsSub)}
        {flag("reopen", w.reopen, w.reopenSub)}
        {flag("soldOut", w.soldOut, w.soldOutSub)}
      </div>
      <div className="gl">{w.quiet}</div>
      <div className="g">
        {pick("maxPerDay", w.atMost, HOURS.slice(1, 11), w.perDay)}
        {pick(
          "fromHour",
          w.from,
          HOURS.filter((h) => h < c.toHour),
          clock,
        )}
        {pick(
          "toHour",
          w.until,
          HOURS.filter((h) => h > c.fromHour),
          clock,
        )}
        {flag("askFirst", w.ask, w.askSub)}
      </div>
      <div className="gl">{w.language}</div>
      <Seg
        value={c.language}
        onPick={(language) => !locked && language !== c.language && void change({ language })}
        options={[
          { id: "am", label: "አማርኛ" },
          { id: "en", label: "English" },
        ]}
      />
      <div className="gl">{w.posts}</div>
      <div className="g">
        <button
          className="it"
          disabled={!usable || !c.canPost}
          onClick={() => nav.go({ name: "manageChannelFollow", code, id })}
        >
          <span>{w.followPost}</span>
          <em>{c.followPost ? w.done : w.notYet}</em>
          <Chev />
        </button>
        <button className="it" onClick={() => nav.go({ name: "manageChannelPosts", code, id })}>
          <span>{w.allPosts}</span>
          <Chev />
        </button>
      </div>
      <div className="g">
        {c.canInvite || c.welcome ? (
          <div className="it tall">
            <span>
              {w.welcome}
              <small className="sub">{w.welcomeSub}</small>
            </span>
            <Switch
              on={c.welcome}
              label={w.welcome}
              disabled={locked || (!usable && !c.welcome)}
              onChange={(welcome) => void change({ welcome })}
            />
          </div>
        ) : (
          <button
            className="it tall"
            disabled={locked || !usable || connect.busy}
            onClick={() => void connect.start(c.kind, true)}
          >
            <span>
              {w.welcome}
              <small className="sub">{w.welcomeNeeds}</small>
            </span>
            <Chev />
          </button>
        )}
      </div>
      {d.canChange ? (
        <div className="g">
          <button className="it" disabled={busy} onClick={() => setAsking(true)}>
            <span className="red-text">{w.disconnect}</span>
          </button>
        </div>
      ) : (
        <p className="foot">{w.ownerChanges}</p>
      )}
      {asking && (
        <Ask
          text={w.disconnectAsk(c.title)}
          yes={w.disconnect}
          no={w.keep}
          busy={busy}
          onYes={() => void disconnect()}
          onNo={() => setAsking(false)}
        />
      )}
    </div>
  );
}

// ── The "Follow us" post ─────────────────────────────────────

export function FollowPostView({ code, id, me, nav }: { code: string; id: number; me: Me; nav: Nav }) {
  const w = tc();
  const u = t();
  const page = useChannels(code);
  const shop = me.shops.find((s) => s.code === code);
  const [typed, setText] = useState<string | null>(null);
  const [gift, setGift] = useState(false);
  const [percent, setPercent] = useState("10");
  const [photo, setPhoto] = useState<{ key: string; preview: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useLeaveGuard(!busy && (typed !== null || photo !== null || gift));
  const d = page.data;
  if (page.error && !d) return <Failed text={page.error} retry={page.reload} />;
  if (!d) return <Loading />;
  const c = d.channels.find((x) => x.id === id);
  if (!c || !shop) return <Failed text={u.notFound} retry={page.reload} />;
  const off = Number(percent);
  // The post goes out in the channel's language, so the preview and the first words are in it too.
  const post = tcIn(c.language);
  const text = typed ?? post.followWords;

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setUploading(true);
    setError(null);
    try {
      setPhoto(await uploadPostPhoto(code, f));
    } catch (e) {
      setError(words(e));
    } finally {
      setUploading(false);
    }
  };
  const send = async () => {
    const fail = (say: string) => {
      window.scrollTo(0, 0);
      setError(say);
    };
    if (text.trim().length < 2) return fail(w.tooShort);
    if (gift && (!Number.isInteger(off) || off < 1 || off > 90)) return fail(w.percentWrong);
    setBusy(true);
    setError(null);
    try {
      await api(`/manage/${code}/channels/${id}/follow-post`, {
        body: { text: text.trim(), photo: photo?.key ?? null, giftPercent: gift ? off : null },
      });
      hapticNotify("success");
      allowLeave();
      nav.replace({ name: "manageChannelPosts", code, id });
    } catch (e) {
      hapticNotify("error");
      fail(words(e));
      setBusy(false);
    }
  };
  return (
    <div className="app own" style={{ paddingBottom: 120 }}>
      <PageTitle text={w.followPost} />
      {error && <Notice text={error} error />}
      <div className="gl">{w.whatTheySee}</div>
      <PostPreview photo={photo?.preview ?? shop.logoUrl} button={post.followButton}>
        <b>{post.onYene(shop.name)}</b>
        <br />
        {text}
        {gift && off > 0 && (
          <>
            <br />
            <br />
            {post.giftLine(off)}
          </>
        )}
      </PostPreview>
      <div className="g">
        <button
          className="it"
          disabled={uploading}
          onClick={() => (photo ? setPhoto(null) : file.current?.click())}
        >
          <span className="a-ink">{uploading ? u.loading : photo ? u.removePhoto : u.addPhoto}</span>
        </button>
      </div>
      <input
        ref={file}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <div className="gl">{w.words}</div>
      <div className="g post-box">
        <textarea
          rows={4}
          maxLength={500}
          aria-label={w.words}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="cnt-l">{text.length} / 500</div>
      </div>
      <div className="gl">{w.gift}</div>
      <div className="g">
        <div className="it tall">
          <span>
            {w.giftRow}
            <small className="sub">{d.gifts ? w.giftRowSub : w.giftPlan}</small>
          </span>
          <Switch on={gift} label={w.giftRow} disabled={!d.gifts} onChange={setGift} />
        </div>
        {gift && (
          <label className="it">
            <span>{w.giftPercent}</span>
            <input
              className="numin"
              inputMode="numeric"
              maxLength={2}
              value={percent}
              onChange={(e) => setPercent(e.target.value.replace(/\D/g, ""))}
            />
            <em>%</em>
          </label>
        )}
      </div>
      {gift && d.gift && d.gift.percent !== off && (
        <p className="foot">{w.giftReplaces(d.gift.code, d.gift.percent)}</p>
      )}
      {!c.canPin && <p className="foot">{w.pinByHand}</p>}
      <div className="bar">
        <button
          className="pill blue"
          disabled={busy || uploading || !d.on || !d.allowed || !c.canPost}
          onClick={() => void send()}
        >
          {busy ? u.loading : c.canPin ? w.postAndPin : w.post}
        </button>
      </div>
    </div>
  );
}

// ── Posts and what they brought ──────────────────────────────

const ICON = {
  items: ["box", "#34c759"],
  discounts: ["tag", "#ff9500"],
  reopen: ["clock", "#5856d6"],
  own: ["chat", "#2a78c0"],
  follow: ["star", "#ff9500"],
} as const;

function postName(p: ChannelPost): string {
  const w = tc();
  if (p.kind === "follow") return w.followPost;
  if (p.kind === "reopen") return w.openAgain;
  if (p.kind === "own") return p.text ?? "";
  if (p.count === 1) return p.name ?? "";
  return p.kind === "items" ? w.nItems(p.count) : w.nDiscounts(p.count);
}

export function ChannelPostsView({ code, id }: { code: string; id?: number }) {
  const w = tc();
  const [sort, setSort] = useState<"new" | "best">("new");
  const path = (before?: number) =>
    `/manage/${code}/channels/posts?${new URLSearchParams({
      ...(id ? { channel: String(id) } : {}),
      ...(sort === "best" ? { sort: "best" } : {}),
      ...(before ? { before: String(before) } : {}),
    })}`;
  const page = useLoad(() => api<ChannelPosts>(path()), [code, id, sort]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const d = page.data;
  // A post on its way shows as sent soon after: look again until it is.
  const moving = d?.posts.some((p) => p.status === "queued") ?? false;
  useRefresh(() => {
    if (!moving || busy) return;
    void api<ChannelPosts>(path()).then(
      (fresh) =>
        // Posts further down that were opened with "Show more" stay.
        page.setData((x) => {
          if (!x || !fresh.posts.length) return x;
          const last = fresh.posts[fresh.posts.length - 1]!.id;
          const older = sort === "new" ? x.posts.filter((p) => p.id < last) : [];
          return { ...fresh, more: older.length ? x.more : fresh.more, posts: [...fresh.posts, ...older] };
        }),
      () => undefined,
    );
  }, 4000);
  if (page.error && !d) return <Failed text={page.error} retry={page.reload} />;
  if (!d) return <Loading />;
  const act = async (run: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await run();
    } catch (e) {
      hapticNotify("error");
      setError(words(e));
    } finally {
      setBusy(false);
    }
  };
  const decide = (p: ChannelPost, post: boolean) =>
    void act(async () => {
      const r = await api<{ result: string | null }>(`/manage/${code}/channels/posts/${p.id}`, {
        body: { post },
      });
      if (r.result) hapticNotify("success");
      else setError(w.answered);
      page.reload();
    });
  const more = () =>
    void act(async () => {
      const next = await api<ChannelPosts>(path(d.posts[d.posts.length - 1]!.id));
      page.setData((x) => (x ? { ...next, posts: [...x.posts, ...next.posts] } : next));
    });
  return (
    <div className="app own">
      <PageTitle text={w.results} />
      {error && <Notice text={error} error />}
      <div className="gl">{w.thisMonth}</div>
      <div className="stats">
        {(
          [
            [d.month.opened, w.opened],
            [d.month.follows, w.newFollowers],
            [d.month.orders, w.orders],
          ] as const
        ).map(([n, label]) => (
          <div key={label}>
            <b>{many(n)}</b>
            <small>{label}</small>
          </div>
        ))}
      </div>
      <Seg
        value={sort}
        onPick={(next) => {
          // The old list goes at once, so "Show more" never mixes the two orders.
          if (next !== sort) page.setData(null);
          setSort(next);
        }}
        options={[
          { id: "new", label: w.newest },
          { id: "best", label: w.best },
        ]}
      />
      {d.posts.length === 0 ? (
        <p className="empty">{w.noPosts}</p>
      ) : (
        <div className="g">
          {d.posts.map((p) => (
            <div key={p.id} className="it tall ch-post">
              {p.photo ? (
                <div className="minipic">
                  <img src={p.photo} alt="" />
                </div>
              ) : (
                <div className="minipic ic" style={{ background: ICON[p.kind][1] }}>
                  <Icon name={ICON[p.kind][0]} size={20} />
                </div>
              )}
              <span>
                <span className="one">{postName(p)}</span>
                <small className="sub">
                  {[
                    day(p.at),
                    id ? null : p.channel,
                    p.status === "sent" ? w.nOpened(p.opened) : p.unsure ? w.unsure : w.status[p.status],
                    p.pinned ? w.pinned : null,
                    p.soldOut ? w.soldOutWord : null,
                  ]
                    .filter((x) => x !== null)
                    // Each part stays in one piece when the line is full.
                    .map((x) => x.replace(/ /g, "\u00a0"))
                    .join(" · ")}
                </small>
                {p.status === "waiting" && (
                  <span className="ch-acts">
                    <button className="lnk" disabled={busy} onClick={() => decide(p, true)}>
                      {w.postYes}
                    </button>
                    <button className="lnk red" disabled={busy} onClick={() => decide(p, false)}>
                      {w.postNo}
                    </button>
                  </span>
                )}
              </span>
              {p.status === "sent" && (
                <em>{p.kind === "follow" && !p.orders ? w.nFollows(p.follows) : w.nOrders(p.orders)}</em>
              )}
            </div>
          ))}
          {d.more && (
            <button className="it" disabled={busy} onClick={more}>
              <span className="a-ink">{w.more}</span>
            </button>
          )}
        </div>
      )}
      <p className="foot">{w.onlyTaps}</p>
    </div>
  );
}

// ── "Send to" and the sheet after adding an item ─────────────

export function ChannelRows({
  channels,
  picked,
  onPick,
}: {
  channels: Channel[];
  picked: number[];
  onPick: (ids: number[]) => void;
}) {
  return channels.map((c) => (
    <div key={c.id} className="it tall">
      <ChannelDot c={c} />
      <span>
        {c.title}
        <small className="sub">{channelSays(c)}</small>
      </span>
      <Switch
        on={picked.includes(c.id)}
        label={c.title}
        onChange={(on) => onPick(on ? [...picked, c.id] : picked.filter((x) => x !== c.id))}
      />
    </div>
  ));
}

/** "Your item is on sale": post it straight away, or not. */
export function PostItemSheet({
  code,
  item,
  channels,
  onClose,
}: {
  code: string;
  item: { publicId: string; name: string; photo: string | null; low: number; high: number };
  channels: Channel[];
  onClose: () => void;
}) {
  const w = tc();
  const [picked, setPicked] = useState<number[]>(channels.length === 1 ? [channels[0]!.id] : []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const said = tcIn((channels.find((c) => c.id === picked[0]) ?? channels[0])?.language ?? "en");
  const low = said.etb(amount(item.low));
  const post = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/manage/${code}/products/${item.publicId}/channel-post`, { body: { channels: picked } });
      hapticNotify("success");
      onClose();
    } catch (e) {
      hapticNotify("error");
      setError(words(e));
      setBusy(false);
    }
  };
  return (
    <div className="sheet-bg">
      <div
        className="sheet ch-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={w.onSale}
        tabIndex={-1}
        ref={(el) => el?.focus()}
        onKeyDown={(e) => e.key === "Escape" && !busy && onClose()}
      >
        <h2>
          {w.onSale}
          <small>{w.postIt}</small>
        </h2>
        {error && <Notice text={error} error />}
        <PostPreview photo={item.photo} button={said.openItem}>
          <b>{item.name}</b>
          <br />
          {item.high > item.low ? said.fromPrice(low) : low}
        </PostPreview>
        <div className="g">
          <ChannelRows channels={channels} picked={picked} onPick={setPicked} />
        </div>
        <div className="ch-btns">
          <button className="pill blue" disabled={busy || picked.length === 0} onClick={() => void post()}>
            {busy ? t().loading : w.postNow}
          </button>
          <button className="pill grey" disabled={busy} onClick={onClose}>
            {w.notNow}
          </button>
        </div>
      </div>
    </div>
  );
}

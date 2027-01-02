import { useRef, useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { api, type Channel } from "../lib/api";
import { dateLocale, t } from "../lib/i18n";
import { tpo } from "../lib/i18n-posts";
import { allowLeave, confirmLeave, leaveBlocked, useLeaveGuard } from "../lib/leave-guard";
import { useLoad, useOffFeatures, useRefresh } from "../lib/load";
import { amount, etb } from "../lib/money";
import { uploadPhoto } from "../lib/photo";
import {
  chunks,
  inTab,
  keepUnticked,
  nextId,
  pieces,
  sizesFrom,
  unticked,
  type PostItem,
  type PostList,
  type PostWords,
  type Tab,
} from "../lib/posts";
import { haptic, hapticNotify, openTelegram } from "../lib/telegram";
import { toSantim } from "../lib/variants";
import { Switch } from "./DeliveryView";
import { Chev, Failed, ItemThumb, Loading, Notice, PageTitle } from "./common";
import { Row, Seg } from "./MoneyParts";

/**
 * "Posts become items" (2 Jan 2027, design-renders-2027-01-01-six/1-posts.png): the items our bot
 * read from a shop's Telegram posts. Only the shop sees them until it puts them on sale.
 */
const says = (e: unknown) => (e instanceof Error ? e.message : t().errSomething);
const usePosts = (code: string) => useLoad(() => api<PostList>(`/manage/${code}/posts`), [code]);

// ── The list ─────────────────────────────────────────────────

export function FromPostsView({ code, nav }: { code: string; nav: Nav }) {
  const w = tpo();
  const page = usePosts(code);
  const [tab, setTab] = useState<Tab | null>(null);
  const [off, setOff] = useState<Set<number>>(() => new Set(unticked(code)));
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const [said, setSaid] = useState<{ text: string; error?: boolean } | null>(null);
  // Posts are still being read when the bot's answer isn't there yet. Only the count is asked for;
  // the list itself, which can be long, comes again when something in it is another.
  useRefresh(() => {
    if (done !== null || asking) return;
    void api<{ version: string }>(`/manage/${code}/posts/count`).then(
      (r) => {
        if (page.data && page.data.version !== r.version) page.reload();
      },
      () => {},
    );
  }, 15_000);
  const d = page.data;
  if (page.error && !d) return <Failed text={page.error} retry={page.reload} />;
  if (!d) return <Loading />;
  const ready = inTab(d.items, "ready");
  const needs = inTab(d.items, "needs");
  const now = tab ?? (ready.length || !needs.length ? "ready" : "needs");
  const ticked = ready.filter((i) => !off.has(i.id));
  const tick = (id: number) => {
    haptic("light");
    const next = new Set(off);
    if (!next.delete(id)) next.add(id);
    keepUnticked(code, next);
    setOff(next);
  };
  const sell = async (each: number | null) => {
    setAsking(false);
    setSaid(null);
    setDone(0);
    let sold = 0;
    let why: string | null = null;
    try {
      for (const some of chunks(ticked.map((i) => i.id))) {
        const r = await api<{
          sold: number;
          left: number;
          why: string | null;
          which: string | null;
          stopped: boolean;
        }>(`/manage/${code}/posts/sell`, {
          body: { ids: some, pieces: each },
          timeoutMs: 60_000,
        });
        sold += r.sold;
        if (r.why && (why === null || r.stopped)) why = r.which ? `${r.which}: ${r.why}` : r.why;
        setDone(sold);
        // The plan is full, or adding was switched off: the rest would hear the same.
        if (r.stopped) break;
      }
    } catch (e) {
      why = says(e);
    }
    hapticNotify(why ? "error" : "success");
    const text = [sold ? w.sold(sold) : null, why, why && sold ? w.notSold(ticked.length - sold) : null];
    setSaid({ text: text.filter(Boolean).join(" "), error: why !== null });
    setDone(null);
    window.scrollTo(0, 0);
    page.reload();
  };
  const cat = (id: number | null) => d.categories.find((c) => c.id === id)?.name ?? null;
  const row = (i: PostItem) => {
    const price = i.priceSantim === null ? null : etb(i.priceSantim);
    const line = i.needs
      ? i.needs === "same"
        ? w.why.same(i.sameAs ?? "")
        : w.why[i.needs]
      : [price, i.sizes.length ? i.sizes.join(", ") : cat(i.categoryId)].filter(Boolean).join(" · ");
    return (
      <div className="ci po-row" key={i.id}>
        {!i.needs && (
          <button
            className="po-tick"
            role="checkbox"
            aria-checked={!off.has(i.id)}
            aria-label={w.tick(i.name)}
            disabled={done !== null}
            onClick={() => tick(i.id)}
          >
            <i className={`pickdot${off.has(i.id) ? "" : " on"}`}>
              {!off.has(i.id) && <Icon name="check" size={16} />}
            </i>
          </button>
        )}
        <button
          className="po-open"
          disabled={done !== null}
          onClick={() => nav.go({ name: "manageFromPost", code, id: i.id, tab: now })}
        >
          <ItemThumb src={i.photos[0]?.url} />
          <div className="m">
            <div className="n">{i.name || w.noName}</div>
            <div className={`v${i.needs ? " low" : ""}`}>{line}</div>
          </div>
          <Chev />
        </button>
      </div>
    );
  };
  const list = now === "ready" ? ready : needs;
  return (
    <div className="app own" style={{ paddingBottom: ready.length ? 120 : 40 }}>
      <PageTitle text={w.title} />
      {!d.on && <Notice text={w.off} />}
      {d.on && !d.selling && d.items.length > 0 && <Notice text={w.sellingOff} />}
      {said && said.text && <Notice text={said.text} error={said.error} />}
      {d.items.length === 0 ? (
        <>
          <div className="au-win">
            <div className="tile" style={{ background: "#2a78c0" }}>
              <Icon name="share" size={28} />
            </div>
            <b>{w.empty}</b>
            <span>{w.emptyNote}</span>
          </div>
          {d.on && (
            <div style={{ padding: "0 16px" }}>
              <button className="pill blue" onClick={() => openTelegram(`https://t.me/${d.bot}`)}>
                {w.openBot}
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <Seg
            value={now}
            onPick={setTab}
            options={[
              { id: "ready", label: w.ready(ready.length) },
              { id: "needs", label: w.needs(needs.length) },
            ]}
          />
          {list.length === 0 ? (
            <p className="empty">{now === "ready" ? w.noneReady : w.noneNeeds}</p>
          ) : (
            <>
              <div className="g">{list.map(row)}</div>
              <p className="foot">
                {w.hidden} {w.month}
              </p>
            </>
          )}
        </>
      )}
      {ready.length > 0 && now === "ready" && (
        <div className="bar">
          <button
            className="pill blue"
            disabled={!ticked.length || done !== null || !d.on || !d.selling}
            onClick={() =>
              d.counted && ticked.some((i) => i.pieces === null) ? setAsking(true) : void sell(null)
            }
          >
            {done !== null ? w.selling(done, ticked.length) : w.sell(ticked.length)}
          </button>
        </div>
      )}
      {asking && <HowMany n={ticked.length} onClose={() => setAsking(false)} onPick={(n) => void sell(n)} />}
    </div>
  );
}

/** Asked once, for all of them: a shop always knows how many it has. */
function HowMany({ n, onClose, onPick }: { n: number; onClose: () => void; onPick: (n: number) => void }) {
  const w = tpo();
  const [each, setEach] = useState("1");
  const count = /^\d{1,6}$/.test(each) ? Number(each) : 0;
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={w.howMany} onClick={(e) => e.stopPropagation()}>
        <h2>{w.howMany}</h2>
        <div className="po-step">
          <button aria-label="−" disabled={count <= 1} onClick={() => setEach(String(count - 1))}>
            −
          </button>
          <input
            inputMode="numeric"
            aria-label={w.howMany}
            value={each}
            maxLength={6}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setEach(e.target.value.replace(/\D/g, ""))}
          />
          <button aria-label="+" disabled={count >= 999_999} onClick={() => setEach(String(count + 1))}>
            +
          </button>
        </div>
        <p className="foot">{w.howManyNote}</p>
        <div style={{ padding: "0 16px" }}>
          <button className="pill blue" disabled={count < 1} onClick={() => onPick(count)}>
            {w.sell(n)}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── One item ─────────────────────────────────────────────────

/** Goes through the list by itself: "Save and next" and "Skip" show the next one in its place. */
export function FromPostView({ code, id, tab, nav }: { code: string; id: number; tab: Tab; nav: Nav }) {
  const page = usePosts(code);
  const [at, setAt] = useState(id);
  const [seen, setSeen] = useState<ReadonlySet<number>>(new Set());
  const d = page.data;
  if (page.error && !d) return <Failed text={page.error} retry={page.reload} />;
  if (!d) return <Loading />;
  const item = d.items.find((i) => i.id === at);
  if (!item) return <Failed text={tpo().gone} retry={nav.back} />;
  const past = new Set(seen).add(at);
  const next = nextId(d.items, tab, at, past);
  const go = () => {
    allowLeave();
    if (next === null) return nav.back();
    setSeen(past);
    setAt(next);
    window.scrollTo(0, 0);
  };
  return <OneItem key={at} code={code} d={d} item={item} last={next === null} onNext={go} />;
}

function OneItem({
  code,
  d,
  item,
  last,
  onNext,
}: {
  code: string;
  d: PostList;
  item: PostItem;
  last: boolean;
  onNext: () => void;
}) {
  const w = tpo();
  const u = t();
  const post = useLoad(() => api<PostWords>(`/manage/${code}/posts/${item.id}`), [code, item.id]);
  const [name, setName] = useState(item.name);
  const [price, setPrice] = useState(item.priceSantim === null ? "" : amount(item.priceSantim));
  const [sizes, setSizes] = useState(item.sizes.join(", "));
  const [categoryId, setCategoryId] = useState(item.categoryId);
  const [count, setCount] = useState(item.pieces === null ? "" : String(item.pieces));
  const [photos, setPhotos] = useState(item.photos);
  const [selected, setSelected] = useState<string | null>(null);
  const [uploading, setUploading] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const state = JSON.stringify([name, price, sizes, categoryId, count, photos.map((p) => p.key)]);
  const [opened] = useState(state);
  useLeaveGuard(!busy && state !== opened);

  const fail = (text: string) => {
    hapticNotify("error");
    setError(text);
    window.scrollTo(0, 0);
  };
  const add = async (files: FileList | null) => {
    const some = Array.from(files ?? []).slice(0, Math.max(0, d.maxPhotos - photos.length - uploading));
    setUploading((n) => n + some.length);
    for (const f of some) {
      try {
        const up = await uploadPhoto(code, f);
        setPhotos((p) => [...p, { key: up.key, url: up.preview }]);
      } catch (e) {
        fail(says(e));
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };
  const save = async () => {
    const priceSantim = toSantim(price);
    if (priceSantim === null) return fail(w.priceWrong);
    setBusy(true);
    setError(null);
    try {
      await api(`/manage/${code}/posts/${item.id}`, {
        method: "PUT",
        body: {
          name,
          priceSantim,
          sizes: d.takesSizes ? sizesFrom(sizes) : [],
          categoryId,
          pieces: count === "" ? null : Number(count),
          photos: photos.map((p) => p.key),
        },
      });
      hapticNotify("success");
      onNext();
    } catch (e) {
      setBusy(false);
      fail(says(e));
    }
  };
  const leave = async () => {
    setBusy(true);
    try {
      await api(`/manage/${code}/posts/${item.id}`, { method: "DELETE" });
      haptic("medium");
      onNext();
    } catch (e) {
      setBusy(false);
      fail(says(e));
    }
  };
  const day =
    item.postedAt &&
    new Date(item.postedAt).toLocaleDateString(dateLocale(), {
      timeZone: "Africa/Addis_Ababa",
      day: "numeric",
      month: "long",
    });
  const sel = photos.findIndex((p) => p.key === selected);
  return (
    <div className="app own" style={{ paddingBottom: 120 }}>
      <PageTitle text={w.check} />
      {error && <Notice text={error} error />}
      {item.needs === "same" && <Notice text={w.sameNote(item.sameAs ?? "")} />}
      {item.needs === "prices" && <Notice text={w.pricesNote} />}
      <div className="po-post">
        {day && <small>{w.yourPost(day)}</small>}
        {!post.data ? (
          <p className="none">{post.error ?? u.loading}</p>
        ) : post.data.words ? (
          <p>
            {pieces(post.data.words, post.data.marks).map((p, i) =>
              p.kind === "left" ? (
                <s key={i}>{p.text}</s>
              ) : p.kind ? (
                <mark key={i} className={p.kind}>
                  {p.text}
                </mark>
              ) : (
                p.text
              ),
            )}
          </p>
        ) : (
          <p className="none">{w.noWords}</p>
        )}
      </div>
      <div className="pstrip">
        {photos.map((p) => (
          <button
            key={p.key}
            className={`pthumb${selected === p.key ? " sel" : ""}`}
            aria-label={u.photo}
            onClick={() => setSelected(selected === p.key ? null : p.key)}
          >
            {p.url && <img src={p.url} alt="" />}
          </button>
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          <div key={`u${i}`} className="pthumb skel">
            {u.uploading}
          </div>
        ))}
        {photos.length + uploading < d.maxPhotos && (
          <button className="pthumb add po-add" aria-label={w.addPhoto} onClick={() => file.current?.click()}>
            <Icon name="plus" size={24} />
          </button>
        )}
        <input
          ref={file}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            void add(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {sel >= 0 && (
        <div className="pactions">
          {sel > 0 && (
            <button
              onClick={() => {
                setPhotos((p) => [p[sel]!, ...p.filter((_, i) => i !== sel)]);
                setSelected(null);
              }}
            >
              {u.makeMain}
            </button>
          )}
          <button
            className="red-text"
            onClick={() => {
              setPhotos((p) => p.filter((_, i) => i !== sel));
              setSelected(null);
            }}
          >
            {w.removePhoto}
          </button>
        </div>
      )}
      <div className="g nt">
        <label className="it">
          <span className="po-k">{w.name}</span>
          <input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="it">
          <span className="po-k">{w.price}</span>
          <input
            inputMode="decimal"
            value={price}
            maxLength={14}
            placeholder="0"
            onChange={(e) => setPrice(e.target.value.replace(/[^\d.,]/g, ""))}
          />
          <em>ETB</em>
        </label>
        {d.takesSizes && (
          <label className="it">
            <span className="po-k">{w.sizes}</span>
            <input
              value={sizes}
              maxLength={200}
              placeholder={w.sizesHint}
              onChange={(e) => setSizes(e.target.value)}
            />
          </label>
        )}
        <label className="it">
          <span className="po-k">{w.category}</span>
          <select
            className={categoryId ? "set" : ""}
            value={categoryId ?? ""}
            onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">{w.none}</option>
            {d.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <Chev />
        </label>
        {d.counted && (
          <label className="it">
            <span className="po-k">{w.pieces}</span>
            <input
              inputMode="numeric"
              value={count}
              maxLength={6}
              placeholder={w.askedLater}
              onChange={(e) => setCount(e.target.value.replace(/\D/g, ""))}
            />
          </label>
        )}
      </div>
      <p className="foot">{w.phones}</p>
      <div className="g">
        <button className="it" disabled={busy} onClick={() => void leave()}>
          <span className="red-text">{w.leaveOut}</span>
        </button>
      </div>
      <div className="bar po-bar">
        <button
          className="pill po-skip"
          disabled={busy}
          onClick={() => (leaveBlocked() ? confirmLeave(onNext) : onNext())}
        >
          {w.skip}
        </button>
        <button
          className="pill blue"
          disabled={busy || uploading > 0 || name.trim().length < 2}
          onClick={() => void save()}
        >
          {busy ? u.loading : uploading > 0 ? u.uploading : last ? w.save : w.saveNext}
        </button>
      </div>
    </div>
  );
}

// ── In "Channel and groups", and above the products ──────────

const PIECES = [1, 2, 3, 4, 5, 10, 20, 50, 100];

/** On a connected channel's own page: its new posts, by themselves. */
export function ChannelReads({
  c,
  locked,
  change,
}: {
  c: Channel;
  locked: boolean;
  change: (patch: Partial<Channel>) => void;
}) {
  const w = tpo();
  const off = useOffFeatures().has("posts_to_items");
  if (off && !c.readPosts) return null;
  const flag = (key: "readPosts" | "readAskFirst", label: string, sub: string) => (
    <div className="it tall">
      <span>
        {label}
        <small className="sub">{sub}</small>
      </span>
      <Switch on={c[key]} label={label} disabled={locked} onChange={(on) => change({ [key]: on })} />
    </div>
  );
  return (
    <>
      <div className="gl">{w.become}</div>
      {off && <Notice text={w.off} />}
      <div className="g">
        {flag("readPosts", w.becomeOn, w.becomeSub)}
        {c.readPosts && flag("readAskFirst", w.ask, w.askSub)}
        {c.readPosts && !c.readAskFirst && (
          <label className="it tall">
            <span>
              {w.each}
              <small className="sub">{w.eachSub}</small>
            </span>
            <select
              className="ltr"
              aria-label={w.each}
              value={c.readPieces}
              disabled={locked}
              onChange={(e) => change({ readPieces: Number(e.target.value) })}
            >
              {[...new Set([...PIECES, c.readPieces])]
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
            </select>
            <Chev />
          </label>
        )}
      </div>
      <p className="foot">{w.never}</p>
    </>
  );
}

const useWaiting = (code: string) =>
  useLoad(() => api<{ waiting: number; bot: string }>(`/manage/${code}/posts/count`), [code]);

/** "Older posts": how to send them, and what was read. */
export function OlderPosts({ code, nav }: { code: string; nav: Nav }) {
  const w = tpo();
  const off = useOffFeatures().has("posts_to_items");
  const n = useWaiting(code).data;
  if (!n || (off && !n.waiting)) return null;
  return (
    <>
      <div className="gl">{w.older}</div>
      <div className="g">
        {!off && (
          <Row
            icon="share"
            colour="#2a78c0"
            label={w.forward}
            sub={w.forwardSub}
            onClick={() => openTelegram(`https://t.me/${n.bot}`)}
          />
        )}
        <Row
          icon="box"
          colour="#34c759"
          label={w.title}
          value={n.waiting}
          onClick={() => nav.go({ name: "manageFromPosts", code })}
        />
      </div>
    </>
  );
}

/** Above the shop's products: only when something waits, or there is nothing to sell yet. */
export function PostsWaiting({ code, always, nav }: { code: string; always: boolean; nav: Nav }) {
  const w = tpo();
  const off = useOffFeatures().has("posts_to_items");
  const n = useWaiting(code).data;
  if (!n || (!n.waiting && (!always || off))) return null;
  return (
    <div className="g">
      <Row
        icon="box"
        colour="#34c759"
        label={w.title}
        sub={n.waiting ? null : w.empty}
        value={n.waiting || undefined}
        onClick={() => nav.go({ name: "manageFromPosts", code })}
      />
    </div>
  );
}

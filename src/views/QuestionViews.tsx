import { useEffect, useRef, useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { api, type Me } from "../lib/api";
import { t } from "../lib/i18n";
import { ts } from "../lib/i18n-sell";
import { useLeaveGuard, allowLeave } from "../lib/leave-guard";
import { stepTime, useLoad, useOffFeatures, useRefresh } from "../lib/load";
import type { ItemTalk, QuestionAbout, Thread, ThreadPage, ThreadRow } from "../lib/sell";
import { askToMessage, haptic, hapticNotify } from "../lib/telegram";
import { Ask, Seg } from "./MoneyParts";
import { Chev, Failed, Loading, Notice, PageTitle } from "./common";

/**
 * Questions (1 January 2027): people write to a shop, or to a person who sells one thing, without
 * showing a phone number. The same page for both sides; what is written stays plain text.
 */

const errorText = (err: unknown) => (err instanceof Error ? err.message : t().tryAgain);

/** A small picture of what is asked about, or a speech bubble when it has none. */
export function AskedPhoto({ src }: { src: string | null }) {
  return src ? (
    <img className="qs-ph" src={src} alt="" loading="lazy" />
  ) : (
    <div className="qs-ph none">
      <Icon name="chat" size={20} />
    </div>
  );
}

function ThreadLine({ r, onOpen }: { r: ThreadRow; onOpen: () => void }) {
  const s = ts();
  // The side that has to write next sees it at once.
  const mine = r.waiting && r.side === "seller";
  return (
    <button className="qs-row" onClick={onOpen}>
      <AskedPhoto src={r.photo} />
      <span className="m">
        <span className="n">
          <b className={r.unread ? "new" : ""}>{r.who}</b>
          <small>{stepTime(r.at)}</small>
        </span>
        <small className="a">{r.name}</small>
        <span className="l">
          <span>{r.last}</span>
          {r.unread ? <i className="cp ac">{s.newWord}</i> : mine && <i className="cp wa">{s.waitingWord}</i>}
        </span>
      </span>
    </button>
  );
}

/** Pages of conversations: the first is fresh each time, "Show more" adds older ones. */
function useThreads(path: string) {
  const first = useLoad(() => api<ThreadPage>(path).then((d) => ({ ...d, path })), [path]);
  const [more, setMore] = useState<{ path: string; rows: ThreadRow[]; next: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  // An answer that belongs to the other tab isn't shown under this one.
  const d = first.data?.path === path ? first.data : null;
  const extra = more?.path === path ? more : null;
  const seen = new Set<number>();
  const rows = [...(d?.threads ?? []), ...(extra?.rows ?? [])].filter(
    (r) => !seen.has(r.id) && seen.add(r.id),
  );
  const next = extra ? extra.next : (d?.next ?? null);
  const loadMore = async () => {
    if (next === null || busy) return;
    setBusy(true);
    try {
      const page = await api<ThreadPage>(`${path}${path.includes("?") ? "&" : "?"}after=${next}`);
      setMore((m) => ({
        path,
        rows: [...(m?.path === path ? m.rows : []), ...page.threads],
        next: page.next,
      }));
    } catch {
      // The button stays, so they can try again.
    } finally {
      setBusy(false);
    }
  };
  return { first, d, rows, next, busy, loadMore };
}

function Threads({
  list,
  empty,
  onOpen,
}: {
  list: ReturnType<typeof useThreads>;
  empty: string;
  onOpen: (id: number) => void;
}) {
  if (list.first.error && !list.d) return <Failed text={list.first.error} retry={list.first.reload} />;
  if (!list.d) return <Loading />;
  if (!list.rows.length) return <p className="empty">{empty}</p>;
  return (
    <>
      <div className="g qs-list">
        {list.rows.map((r) => (
          <ThreadLine key={r.id} r={r} onOpen={() => onOpen(r.id)} />
        ))}
      </div>
      {list.next !== null && (
        <div style={{ padding: "0 16px 18px" }}>
          <button className="pill grey" disabled={list.busy} onClick={() => void list.loadMore()}>
            {list.busy ? t().loading : t().showMore}
          </button>
        </div>
      )}
    </>
  );
}

/** What this person asked, and what people ask about the things they sell. */
export function MyQuestionsView({ nav }: { nav: Nav }) {
  const s = ts();
  const list = useThreads("/questions");
  return (
    <div className="app">
      <PageTitle text={s.myQuestions} />
      <Threads list={list} empty={s.noQuestions} onOpen={(id) => nav.go({ name: "marketQuestion", id })} />
    </div>
  );
}

/** The shop's questions: those waiting for an answer first. Everyone in the shop can answer. */
export function ShopQuestionsView({ code, nav }: { code: string; nav: Nav }) {
  const s = ts();
  const [tab, setTab] = useState<"waiting" | "all">("waiting");
  const list = useThreads(`/manage/${code}/questions?tab=${tab}`);
  const n = list.first.data?.waiting ?? 0;
  return (
    <div className="app own">
      <PageTitle text={s.questions} />
      <Seg
        options={[
          { id: "waiting", label: n ? `${s.toAnswer} · ${n}` : s.toAnswer },
          { id: "all", label: s.all },
        ]}
        value={tab}
        onPick={setTab}
      />
      <Threads
        list={list}
        empty={tab === "waiting" ? s.noQuestionsShop : s.noQuestions}
        onOpen={(id) => nav.go({ name: "manageQuestion", code, id })}
      />
    </div>
  );
}

/** The writing line at the bottom of a conversation. */
function WriteBar({
  busy,
  onSend,
  text,
  setText,
  hint,
}: {
  busy: boolean;
  onSend: () => void;
  text: string;
  setText: (v: string) => void;
  hint: string;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 130)}px`;
  }, [text]);
  return (
    <div className="bar qs-bar">
      <textarea
        ref={box}
        rows={1}
        value={text}
        aria-label={hint}
        placeholder={hint}
        maxLength={500}
        onChange={(e) => setText(e.target.value)}
      />
      <button
        className="qs-send"
        aria-label={t().send}
        disabled={busy || text.trim().length < 2}
        onClick={onSend}
      >
        <Icon name="up" size={20} stroke={2.4} />
      </button>
    </div>
  );
}

/** Before the first message: what it is about, and the writing line. */
export function AskView({
  about,
  me,
  onAllowed,
  nav,
}: {
  about: QuestionAbout;
  me: Me;
  onAllowed: () => void;
  nav: Nav;
}) {
  const s = ts();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useLeaveGuard(!busy && text.trim() !== "");
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<{ id: number }>("/questions", {
        body: { kind: about.kind, id: about.id, shop: about.shop, body: text.trim() },
      });
      hapticNotify("success");
      allowLeave();
      nav.replace({ name: "marketQuestion", id });
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <div className="app qs-page">
      <PageTitle text={s.askTitle} />
      <div className="g">
        <div className="it tall">
          <AskedPhoto src={about.photo} />
          <span>
            {about.name}
            <small className="sub">{about.who}</small>
          </span>
        </div>
      </div>
      <p className="foot">{s.askHint}</p>
      {error && <Notice text={error} error />}
      {!me.canMessage && <AllowRow onAllowed={onAllowed} />}
      <WriteBar busy={busy} onSend={() => void send()} text={text} setText={setText} hint={s.writeHere} />
    </div>
  );
}

/** The bot can only tell about an answer when the person lets it write. */
function AllowRow({ onAllowed }: { onAllowed: () => void }) {
  const s = ts();
  return (
    <div className="g">
      <button className="it" onClick={() => void askToMessage().then((ok) => ok && onAllowed())}>
        <div className="tile" style={{ background: "#2aabee" }}>
          <Icon name="bell" size={18} />
        </div>
        <span>{s.allowBot}</span>
        <em className="qs-allow">{s.allow}</em>
      </button>
    </div>
  );
}

/** One conversation, for either side. */
export function QuestionView({
  id,
  me,
  onAllowed,
  nav,
}: {
  id: number;
  me: Me;
  onAllowed: () => void;
  nav: Nav;
}) {
  const s = ts();
  const w = t();
  const load = useLoad(() => api<Thread>(`/questions/${id}`), [id]);
  useRefresh(load.reload, 15_000);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  useLeaveGuard(!busy && text.trim() !== "");
  const end = useRef<HTMLDivElement>(null);
  const count = load.data?.messages.length ?? 0;
  // The newest message is at the bottom, as in any chat.
  useEffect(() => {
    if (count) end.current?.scrollIntoView({ block: "end" });
  }, [count]);

  if (load.error && !load.data) return <Failed text={load.error} retry={load.reload} />;
  const d = load.data;
  if (!d) return <Loading />;

  const run = async (act: () => Promise<Thread | null>) => {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      const next = await act();
      if (next) load.setData(next);
      else load.reload();
      return true;
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    const body = text.trim();
    if (await run(() => api<Thread>(`/questions/${id}`, { body: { body } }))) {
      haptic();
      setText("");
    }
  };
  const open =
    d.publicId && d.kind === "thing"
      ? () => nav.go({ name: "marketThing", id: d.publicId! })
      : d.publicId && d.kind === "item" && d.shop
        ? () => nav.go({ name: "product", code: d.shop!, id: d.publicId! })
        : undefined;

  return (
    <div className="app qs-page">
      <PageTitle text={d.who} />
      <div className="g">
        <button className="it tall" disabled={!open} onClick={open}>
          <AskedPhoto src={d.photo} />
          <span>{d.name}</span>
          {open && <Chev />}
        </button>
      </div>
      <div className="qs-talk">
        {d.messages.map((m) => (
          <div key={m.id} className={`qs-msg${m.mine ? " mine" : ""}`}>
            <p>{m.body}</p>
            <small>{[m.by, stepTime(m.at)].filter(Boolean).join(" · ")}</small>
            {d.canPublish && m.mine && (
              <button
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await api(`/manage/${d.shop}/questions/${m.id}/show`, { body: { show: !m.public } });
                    return null;
                  })
                }
              >
                {m.public ? s.hideFromItem : s.showOnItem}
              </button>
            )}
          </div>
        ))}
      </div>
      {d.canPublish && d.messages.some((m) => m.mine) && <p className="foot">{s.showNote}</p>}
      {error && <Notice text={error} error />}
      {d.side === "buyer" && !me.canMessage && <AllowRow onAllowed={onAllowed} />}
      {d.stopped ? (
        <p className="empty">{s.stopped}</p>
      ) : (
        <p className="qs-acts">
          <button onClick={() => setAsking(true)}>{s.stop}</button>
          <button onClick={() => nav.go({ name: "marketReport", talk: id, title: d.name })}>
            {s.reportTalk}
          </button>
        </p>
      )}
      <div ref={end} className="qs-end" />
      {d.canWrite ? (
        <WriteBar busy={busy} onSend={() => void send()} text={text} setText={setText} hint={s.writeHere} />
      ) : (
        !d.stopped && <p className="empty">{s.cantWrite}</p>
      )}
      {asking && (
        <Ask
          text={s.stopAsk}
          yes={s.stop}
          no={w.cancel}
          busy={busy}
          onNo={() => setAsking(false)}
          onYes={() =>
            void run(async () => {
              await api(`/questions/${id}/stop`, { method: "POST", body: {} });
              return null;
            }).then(() => setAsking(false))
          }
        />
      )}
    </div>
  );
}

/** On an item's page: "Ask about this item", and answers the shop chose to show. */
export function ItemQuestions({
  talk,
  about,
  nav,
}: {
  talk: ItemTalk;
  /** Left out for the shop's own team, who can't ask themselves. */
  about?: QuestionAbout;
  nav: Nav;
}) {
  const s = ts();
  const off = useOffFeatures().has("questions");
  return (
    <>
      {about && !(off && talk.question === null) && (
        <div className="g">
          <button
            className="it tall"
            onClick={() => {
              haptic();
              nav.go(
                talk.question === null
                  ? { name: "marketAsk", about }
                  : { name: "marketQuestion", id: talk.question },
              );
            }}
          >
            <div className="tile" style={{ background: "#34c759" }}>
              <Icon name="chat" size={18} />
            </div>
            <span>
              {talk.question === null ? s.askShop : s.seeAnswer}
              {talk.question === null && <small className="sub">{s.askShopSub}</small>}
            </span>
            <Chev />
          </button>
        </div>
      )}
      {talk.answers.length > 0 && (
        <>
          <div className="gl">{s.answered}</div>
          <div className="g">
            {talk.answers.map((a) => (
              <div key={a.id} className="qs-qa">
                <b>{a.question}</b>
                <p>{a.answer}</p>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

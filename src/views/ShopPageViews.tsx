import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Nav } from "../App";
import { Icon, ProductArt } from "../components/Icon";
import {
  ApiError,
  api,
  type CatalogueSetup,
  type ManageProductRow,
  type Me,
  type ProductCard,
  type ShopPage,
} from "../lib/api";
import { accentFor, textAccent, tint } from "../lib/colour";
import { t } from "../lib/i18n";
import { td } from "../lib/i18n-desk";
import { tp } from "../lib/i18n-page";
import { allowLeave, useLeaveGuard } from "../lib/leave-guard";
import { useDebounced, useLoad, when } from "../lib/load";
import { etb } from "../lib/money";
import { uploadPagePhoto } from "../lib/photo";
import {
  canAdd,
  dropPart,
  fromBox,
  isEmpty,
  lookDays,
  LOOK_COLOUR,
  LOOK_KEYS,
  movePart,
  newPart,
  putPart,
  samePage,
  toBox,
  type BannerWords,
  type Look,
  type LookKey,
  type Opens,
  type PageDoc,
  type PageEditor,
  type Part,
  type PartKind,
} from "../lib/shop-page";
import { haptic, hapticNotify } from "../lib/telegram";
import { useTheme } from "../lib/theme";
import { Failed, Loading, Notice, PageTitle } from "./common";
import { DeskButton, DeskHead } from "./ComputerViews";
import { Switch } from "./DeliveryView";
import { Field } from "./FormParts";
import { Banner, Card } from "./FrontParts";
import { Ask, Row } from "./MoneyParts";
import { ShopView } from "./ShopView";

const words = (e: unknown) => (e instanceof Error ? e.message : t().errSomething);
const PART_ICON: Record<PartKind, [string, string]> = {
  line: ["megaphone", "#ff2d55"],
  banner: ["camera", "#2a78c0"],
  collection: ["star", "#ff9500"],
  new: ["clock", "#34c759"],
  best: ["chart", "#5856d6"],
  faq: ["help", "#8e8e93"],
  about: ["shop", "#5ac8fa"],
};
/** The day alone ("8 Jan"), in Addis time. */
const dayOf = (iso: string) =>
  when(iso)
    .replace(/^\S+\s/, "")
    .replace(/,?\s*\d{2}:\d{2}$/, "");

const docOf = (p: PageDoc): PageDoc => ({ parts: p.parts, looks: p.looks });
const put = (code: string, version: number, doc: PageDoc) =>
  api<PageEditor>(`/manage/${code}/page`, { method: "PUT", body: { version, ...docOf(doc) } });

function partLabel(p: Part): string {
  return p.kind === "collection" && p.title ? p.title : tp().partName[p.kind];
}
function partSub(x: Part): string {
  const p = tp();
  if (x.kind === "new" || x.kind === "best") return p.fillsItself;
  if (isEmpty(x)) return p.nothingYet;
  if (x.kind === "line") return x.text;
  if (x.kind === "collection") return p.collectionOf(x.items.length);
  if (x.kind === "faq") return p.nAnswers(x.items.length);
  if (x.kind === "about") return x.text || p.partSay.about;
  const dates =
    x.from && x.until
      ? p.withDates(dayOf(x.from), dayOf(x.until))
      : x.from
        ? p.sinceDate(dayOf(x.from))
        : x.until
          ? p.untilDate(dayOf(x.until))
          : null;
  return [x.title, dates].filter(Boolean).join(" · ") || p.partSay.banner;
}

/** It can't be saved as it is: trying again won't help. */
const refused = (e: unknown) =>
  e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429;

type Make = (doc: PageDoc) => PageDoc;

/**
 * The editor's page, changed on screen at once and saved one after another. What is kept until it
 * is saved are the changes themselves, not the finished page: when someone else saved first, they
 * are made again on the newest page, so nobody's work is lost. Words being typed wait a moment
 * (`wait`); leaving the page sends them at once. After a dropped connection they are sent again by
 * themselves, and nothing can be published until they are saved.
 */
function usePageDoc(code: string) {
  const page = useLoad(() => api<PageEditor>(`/manage/${code}/page`), [code]);
  const [ahead, setAhead] = useState<PageDoc | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Goes up when the page on the server replaced what was here: an open form starts again. */
  const [round, setRound] = useState(0);
  const base = useRef<PageEditor | null>(null);
  const unsaved = useRef<Make[]>([]);
  const timer = useRef(0);
  const running = useRef(false);
  const failing = useRef(false);
  const here = useRef(true);
  /** They left without saving: a photo that arrives after that is not saved either. */
  const dropped = useRef(false);
  /** Tries made after this page was left; then it is given up. */
  const away = useRef(0);
  useEffect(() => {
    base.current = page.data;
  }, [page.data]);
  const accept = (p: PageEditor) => {
    base.current = p;
    page.setData(p);
  };
  const made = () => unsaved.current.reduce((doc, make) => make(doc), docOf(base.current!));
  const run = async () => {
    clearTimeout(timer.current);
    timer.current = 0;
    if (running.current) return;
    running.current = true;
    let tries = 0;
    while (unsaved.current.length) {
      const sent = unsaved.current.length;
      const doc = made();
      const done = () => {
        unsaved.current = unsaved.current.slice(sent);
      };
      try {
        accept(await put(code, base.current!.version, doc));
        done();
        setError(null);
        failing.current = false;
      } catch (e) {
        try {
          if (e instanceof ApiError && e.code === "conflict" && ++tries <= 3) {
            const newest = await api<PageEditor>(`/manage/${code}/page`);
            // Our own save whose answer was lost: nobody else was here, go on from it.
            const own = samePage(newest, doc);
            accept(newest);
            if (own) {
              done();
              setError(null);
              failing.current = false;
            } else setRound((n) => n + 1);
            setAhead(made());
            continue;
          }
          if (refused(e) && !(e instanceof ApiError && e.status === 422)) {
            // Not allowed at all: show what the server has.
            accept(await api<PageEditor>(`/manage/${code}/page`));
            unsaved.current = [];
            setRound((n) => n + 1);
          }
        } catch {
          // No connection for that either: the changes stay here and are tried again below.
        }
        if (!failing.current) hapticNotify("error");
        setError(words(e));
        failing.current = true;
        // A 422 (such as a first day after the last one) waits for the next change to put it right.
        if (unsaved.current.length && !(e instanceof ApiError && e.status === 422))
          if (here.current || (away.current += 1) <= 5)
            timer.current = window.setTimeout(() => void latest.current(), 4000);
        break;
      }
    }
    running.current = false;
    if (!unsaved.current.length) setAhead(null);
  };
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    here.current = true;
    dropped.current = false;
    return () => {
      here.current = false;
      // With an error on screen they were asked, and chose to leave without saving.
      if (failing.current) {
        dropped.current = true;
        clearTimeout(timer.current);
        unsaved.current = [];
      } else if (unsaved.current.length) void latest.current();
    };
  }, []);
  const waiting = ahead !== null;
  useLeaveGuard(waiting && error !== null);
  // Closing the browser's tab ends everything at once, so it asks also while a save is on its way.
  useEffect(() => {
    if (!waiting) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [waiting]);
  /** `make` gets the newest page, also when it is called late or again; twice must be as once. */
  const change = (make: Make, wait = 0) => {
    if (dropped.current) return;
    unsaved.current = [...unsaved.current, make];
    setAhead(made());
    clearTimeout(timer.current);
    if (wait && here.current) timer.current = window.setTimeout(() => void latest.current(), wait);
    else void latest.current();
  };
  return { page, shown: page.data && { ...page.data, ...ahead }, saving: waiting, error, change, round };
}

/** The list of the page's parts: switch them on and off, drag them, open them (picture 3). */
export function ShopPageView({
  code,
  me,
  nav,
  onPublished,
}: {
  code: string;
  me: Me;
  nav: Nav;
  onPublished: () => void;
}) {
  const p = tp();
  const { page, shown, saving, error, change } = usePageDoc(code);
  const [adding, setAdding] = useState(false);
  const [undo, setUndo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const owner = me.shops.find((s) => s.code === code)?.role === "owner";
  const [now] = useState(() => Date.now());
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  if (!shown) return <Loading />;

  const act = async (what: "publish" | "reset") => {
    setBusy(true);
    setNote(null);
    try {
      page.setData(
        await api<PageEditor>(`/manage/${code}/page/${what}`, {
          method: "POST",
          body: { version: shown.version },
        }),
      );
      hapticNotify("success");
      if (what === "publish") {
        onPublished();
        setNote({ text: p.published });
      }
    } catch (e) {
      hapticNotify("error");
      setNote({ text: words(e), error: true });
      page.reload();
    } finally {
      setBusy(false);
      setUndo(false);
    }
  };
  const room = canAdd(shown.parts);
  const lookSay = (k: LookKey) => {
    const l = shown.looks[k];
    if (!l) return undefined;
    if (Date.parse(l.until) <= now) return p.lookOver;
    return Date.parse(l.from) > now ? p.lookFrom(dayOf(l.from)) : p.lookOnUntil(dayOf(l.until));
  };

  return (
    <div className="app own" style={{ paddingBottom: 150 }}>
      <PageTitle text={p.shopPage} />
      {(error ?? note) && <Notice text={error ?? note!.text} error={Boolean(error) || note?.error} />}
      <div className="gl">{p.topToBottom}</div>
      <PartList
        parts={shown.parts}
        onMove={(from, to) => {
          const { id } = shown.parts[from]!;
          change((doc) => ({
            ...doc,
            parts: movePart(
              doc.parts,
              doc.parts.findIndex((x) => x.id === id),
              to,
            ),
          }));
        }}
        onOpen={(x) => nav.go({ name: "managePart", code, id: x.id })}
        onSwitch={(x, on) =>
          // Nothing in it yet: switching it on is asking to fill it.
          on && isEmpty(x)
            ? nav.go({ name: "managePart", code, id: x.id })
            : change((doc) => ({
                ...doc,
                parts: doc.parts.map((y) => (y.id === x.id ? { ...y, on } : y)),
              }))
        }
      />
      <p className="foot">
        {p.dragNote} {p.belowNote}
      </p>
      {room.length > 0 && (
        <div className="g">
          <button className="it" onClick={() => setAdding(true)}>
            <span className="a-ink">+ {p.addPart}</span>
          </button>
        </div>
      )}
      <div className="gl">{p.looks}</div>
      <div className="g">
        {LOOK_KEYS.map((k) => (
          <Row
            key={k}
            icon="brush"
            colour={LOOK_COLOUR[k]}
            label={p.look[k]}
            value={shown.tools ? lookSay(k) : undefined}
            onClick={shown.tools ? () => nav.go({ name: "managePageLook", code, look: k }) : undefined}
          />
        ))}
        {!shown.tools && owner && (
          <button className="it" onClick={() => nav.go({ name: "manageBilling", code })}>
            <span className="a-ink">{p.seePlans}</span>
          </button>
        )}
      </div>
      <p className="foot">{shown.tools ? p.lookNote : p.lookPlanNote}</p>

      <div className="bar col">
        {(!shown.published || shown.changed) && (
          <p>
            {shown.published ? p.notPublished : p.neverPublished}{" "}
            {shown.published && (
              <button className="lnk in" disabled={busy || saving} onClick={() => setUndo(true)}>
                {p.undoAll}
              </button>
            )}
          </p>
        )}
        <div className="duo">
          <button
            className="pill grey"
            disabled={saving}
            onClick={() => nav.go({ name: "managePageSee", code })}
          >
            {p.seeFirst}
          </button>
          <button
            className="pill blue"
            disabled={busy || saving || (shown.published && !shown.changed)}
            onClick={() => void act("publish")}
          >
            {busy ? p.publishing : p.publish}
          </button>
        </div>
      </div>

      {adding && (
        <Sheet title={p.addPart} onClose={() => setAdding(false)}>
          <div className="g">
            {room.map((k) => (
              <Row
                key={k}
                icon={PART_ICON[k][0]}
                colour={PART_ICON[k][1]}
                label={p.partName[k]}
                sub={p.partSay[k]}
                onClick={() => {
                  setAdding(false);
                  nav.go({ name: "managePart", code, add: k });
                }}
              />
            ))}
          </div>
        </Sheet>
      )}
      {undo && (
        <Ask
          text={p.undoAsk}
          yes={p.undoAll}
          no={p.keep}
          busy={busy}
          onYes={() => void act("reset")}
          onNo={() => setUndo(false)}
        />
      )}
    </div>
  );
}

/** The same page at a desk: the parts, the open part, and the phone as buyers will see it. */
export function DeskPageView({
  code,
  me,
  nav,
  loadShop,
  onPublished,
}: {
  code: string;
  me: Me;
  nav: Nav;
  loadShop: (code: string) => Promise<ShopPage>;
  onPublished: () => void;
}) {
  const p = tp();
  const d = td();
  const { page, shown, saving, error, change, round: again } = usePageDoc(code);
  const shop = useLoad(() => loadShop(code), [code]);
  // The open part; a new one is kept here until it has something in it.
  const [open, setOpen] = useState<{ id: string; fresh?: Part } | null>(null);
  const [adding, setAdding] = useState(false);
  const [undo, setUndo] = useState(false);
  const [busy, setBusy] = useState(false);
  // Undo brings older words back: the open part starts again from them.
  const [round, setRound] = useState(0);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const owner = me.shops.find((s) => s.code === code)?.role === "owner";
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  if (!shown || !page.data) return <Loading />;
  const now = page.data;
  const first = shown.parts.find((x) => x.kind !== "new" && x.kind !== "best");
  const openId = open?.id ?? first?.id;
  const saved = shown.parts.find((x) => x.id === openId);
  const part = saved ?? open?.fresh;
  const room = canAdd(shown.parts);

  const act = async (what: "publish" | "reset" | "phone") => {
    setBusy(true);
    setNote(null);
    try {
      if (what === "phone") {
        await api(`/manage/${code}/page/phone`, { method: "POST", body: {} });
        setNote({ text: d.sentPhone });
        return;
      }
      page.setData(
        await api<PageEditor>(`/manage/${code}/page/${what}`, {
          method: "POST",
          body: { version: now.version },
        }),
      );
      if (what === "publish") {
        onPublished();
        setNote({ text: p.published });
      } else setRound((n) => n + 1);
    } catch (e) {
      setNote({ text: words(e), error: true });
      page.reload();
    } finally {
      setBusy(false);
      setUndo(false);
    }
  };

  return (
    <div className="pc-page">
      <DeskHead title={p.shopPage}>
        <DeskButton
          label={d.undo}
          disabled={busy || saving || !now.published || !now.changed}
          onClick={() => setUndo(true)}
        />
        <DeskButton label={d.seePhone} disabled={busy || saving} onClick={() => void act("phone")} />
        <DeskButton
          main
          label={saving ? p.saving : p.publish}
          disabled={busy || saving || (now.published && !now.changed)}
          onClick={() => void act("publish")}
        />
      </DeskHead>
      <div className="pc-say" role="status">
        {error || note ? (
          <p className={error || note?.error ? "err" : ""}>{error ?? note!.text}</p>
        ) : !now.published ? (
          <p>{p.neverPublished}</p>
        ) : now.changed || saving ? (
          <p>{d.savedSelf}</p>
        ) : null}
      </div>
      {/* While it is published nothing can change under it. */}
      <div className="pc-three" inert={busy}>
        <div className="app own">
          <div className="gl">{d.parts}</div>
          <PartList
            parts={shown.parts}
            open={openId}
            onMove={(from, to) => {
              const { id } = shown.parts[from]!;
              change((doc) => ({
                ...doc,
                parts: movePart(
                  doc.parts,
                  doc.parts.findIndex((x) => x.id === id),
                  to,
                ),
              }));
            }}
            onOpen={(x) => setOpen({ id: x.id })}
            onSwitch={(x, on) =>
              on && isEmpty(x)
                ? setOpen({ id: x.id })
                : change((doc) => ({
                    ...doc,
                    parts: doc.parts.map((y) => (y.id === x.id ? { ...y, on } : y)),
                  }))
            }
          />
          <p className="foot">{p.dragNote}</p>
          {room.length > 0 && (
            <div className="g">
              <button className="it" aria-expanded={adding} onClick={() => setAdding(!adding)}>
                <span className="a-ink">+ {p.addPart}</span>
              </button>
              {adding &&
                room.map((k) => (
                  <Row
                    key={k}
                    icon={PART_ICON[k][0]}
                    colour={PART_ICON[k][1]}
                    label={p.partName[k]}
                    sub={p.partSay[k]}
                    onClick={() => {
                      const made = newPart(
                        k,
                        shown.parts.map((x) => x.id),
                      );
                      setAdding(false);
                      // New arrivals and best sellers fill themselves: nothing to type first.
                      if (!isEmpty(made)) change((doc) => ({ ...doc, parts: putPart(doc.parts, made) }));
                      setOpen({ id: made.id, fresh: made });
                    }}
                  />
                ))}
            </div>
          )}
          <div className="gl">{p.looks}</div>
          <div className="g">
            {LOOK_KEYS.map((k) => (
              <Row
                key={k}
                icon="brush"
                colour={LOOK_COLOUR[k]}
                label={p.look[k]}
                onClick={shown.tools ? () => nav.go({ name: "managePageLook", code, look: k }) : undefined}
              />
            ))}
          </div>
          <p className="foot">{shown.tools || !owner ? p.lookNote : p.lookPlanNote}</p>
        </div>
        <div>
          {part && part.kind !== "new" && part.kind !== "best" ? (
            <>
              <div className="gl pc-gl">{partLabel(part)}</div>
              <PartForm
                key={`${part.id}:${round}:${again}`}
                code={code}
                page={{ ...now, ...docOf(shown) }}
                start={part}
                fresh={!saved}
                nav={nav}
                live={{
                  change: (x, changed) =>
                    change((doc) => {
                      const was = doc.parts.find((y) => y.id === x.id);
                      // Someone else took it off the page meanwhile: it stays off.
                      if (!was && saved) return doc;
                      // Only what was changed here: someone else may have changed the rest of it.
                      // Its switch may have been moved meanwhile; filling an empty part shows it.
                      const next = was
                        ? ({ ...was, ...changed, on: isEmpty(was) || was.on } as Part)
                        : { ...x, on: true };
                      return { ...doc, parts: putPart(doc.parts, next) };
                    }, 600),
                  remove: () => {
                    change((doc) => dropPart(doc, part.id));
                    setOpen(null);
                  },
                }}
              />
            </>
          ) : (
            <p className="pc-pick">{part ? p.fillsItself : d.pickPart}</p>
          )}
        </div>
        <div className="pc-phone" aria-label={p.previewNote}>
          <div>
            {shop.data && (
              <LookColours colour={now.front.accent}>
                <div className="pc-still" inert>
                  <ShopView
                    code={code}
                    page={{ ...shop.data, front: now.front.parts }}
                    loadShop={loadShop}
                    nav={nav}
                    draft
                  />
                </div>
              </LookColours>
            )}
          </div>
        </div>
      </div>
      {undo && (
        <Ask
          text={p.undoAsk}
          yes={p.undoAll}
          no={p.keep}
          busy={busy}
          onYes={() => void act("reset")}
          onNo={() => setUndo(false)}
        />
      )}
    </div>
  );
}

/** A row being dragged: where it began, where it would land, and how tall every row is. */
interface Drag {
  from: number;
  to: number;
  dy: number;
  y: number;
  heights: number[];
}

/** The rows, dragged by their lines; the arrow keys move a row too. */
function PartList({
  parts,
  onMove,
  onOpen,
  onSwitch,
  open,
}: {
  parts: Part[];
  /** The part open beside the list, on a computer. */
  open?: string | null;
  onMove: (from: number, to: number) => void;
  onOpen: (p: Part) => void;
  onSwitch: (p: Part, on: boolean) => void;
}) {
  const p = tp();
  const rows = useRef<Array<HTMLDivElement | null>>([]);
  const [drag, setDrag] = useState<Drag | null>(null);

  const move = (y: number) => {
    if (!drag) return;
    const dy = y - drag.y;
    const above = drag.heights.slice(0, drag.from).reduce((a, b) => a + b, 0);
    const middle = above + drag.heights[drag.from]! / 2 + dy;
    let to = 0;
    let end = drag.heights[0]!;
    while (to < parts.length - 1 && middle > end) {
      to += 1;
      end += drag.heights[to]!;
    }
    if (to !== drag.to) haptic("light");
    setDrag({ ...drag, to, dy });
  };
  const drop = (keep: boolean) => {
    if (drag && keep && drag.to !== drag.from) onMove(drag.from, drag.to);
    setDrag(null);
  };
  const styleOf = (i: number): CSSProperties | undefined => {
    if (!drag) return undefined;
    if (i === drag.from) return { transform: `translateY(${drag.dy}px)`, zIndex: 2 };
    const h = drag.heights[drag.from]!;
    const by = i > drag.from && i <= drag.to ? -h : i < drag.from && i >= drag.to ? h : 0;
    return { transform: `translateY(${by}px)`, transition: "transform 0.18s" };
  };

  return (
    <div className={`g parts${drag ? " moving" : ""}`}>
      {parts.map((x, i) => {
        const plain = x.kind === "new" || x.kind === "best";
        const text = (
          <span>
            {partLabel(x)}
            <small className="sub">{partSub(x)}</small>
          </span>
        );
        return (
          <div
            key={x.id}
            ref={(el) => {
              rows.current[i] = el;
            }}
            className={`it tall${drag?.from === i ? " up" : ""}${open === x.id ? " sel" : ""}`}
            style={styleOf(i)}
          >
            <button
              className="grip"
              aria-label={p.drag(partLabel(x))}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                const heights = rows.current.slice(0, parts.length).map((r) => r?.offsetHeight ?? 62);
                haptic("light");
                setDrag({ from: i, to: i, dy: 0, y: e.clientY, heights });
              }}
              onPointerMove={(e) => move(e.clientY)}
              onPointerUp={() => drop(true)}
              onPointerCancel={() => drop(false)}
              onKeyDown={(e) => {
                const to = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : i;
                if (to === i || to < 0 || to >= parts.length) return;
                e.preventDefault();
                onMove(i, to);
              }}
            >
              <i />
              <i />
              <i />
            </button>
            {plain ? (
              text
            ) : (
              <button className="partb" onClick={() => onOpen(x)}>
                {text}
              </button>
            )}
            <Switch on={x.on} label={partLabel(x)} onChange={(on) => onSwitch(x, on)} />
          </div>
        );
      })}
    </div>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div
        className="sheet own tallsheet"
        role="dialog"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

// ── One part ────────────────────────────────────────────────

/** Loads the page, then opens the part (or an empty new one) for changing. */
export function PartView({ code, id, add, nav }: { code: string; id?: string; add?: PartKind; nav: Nav }) {
  const page = useLoad(() => api<PageEditor>(`/manage/${code}/page`), [code]);
  // Made once: its id is by chance, and a form drawn again must stay the same form.
  const [made] = useState(() => (add ? newPart(add, []) : null));
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  if (!page.data) return <Loading />;
  const part = made ?? page.data.parts.find((p) => p.id === id);
  if (!part) return <Failed text={t().notFound} retry={page.reload} />;
  return <PartForm key={part.id} code={code} page={page.data} start={part} fresh={Boolean(add)} nav={nav} />;
}

/**
 * Saves the whole page with one thing changed, then goes back to the list. When the page was saved
 * meanwhile (a switch tapped just before, someone else), the same change is made on the newest one.
 */
function useSave(code: string, page: PageEditor, nav: Nav) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (make: (doc: PageDoc) => PageDoc) => {
    setBusy(true);
    setError(null);
    try {
      try {
        await put(code, page.version, make(docOf(page)));
      } catch (e) {
        if (!(e instanceof ApiError && e.code === "conflict")) throw e;
        const newest = await api<PageEditor>(`/manage/${code}/page`);
        await put(code, newest.version, make(docOf(newest)));
      }
      hapticNotify("success");
      allowLeave();
      nav.back();
    } catch (e) {
      hapticNotify("error");
      setError(words(e));
      setBusy(false);
    }
  };
  return { busy, error, save };
}

function PartForm({
  code,
  page,
  start,
  fresh,
  nav,
  live,
}: {
  code: string;
  page: PageEditor;
  start: Part;
  fresh: boolean;
  nav: Nav;
  /** On a computer every change is saved by itself, and shows in the phone beside it. */
  live?: { change: (part: Part, changed: Partial<Part>) => void; remove: () => void };
}) {
  const p = tp();
  const [part, putPartHere] = useState<Part>(start);
  const newest = useRef(start);
  const sendLive = useRef(live?.change);
  useEffect(() => {
    sendLive.current = live?.change;
  });
  /** Also works after this form was left: a photo may arrive later. */
  const setPart = (next: Part | ((old: Part) => Part)) => {
    const old = newest.current;
    const made = typeof next === "function" ? next(old) : next;
    const changed = Object.fromEntries(
      Object.entries(made).filter(([k, v]) => v !== old[k as keyof Part]),
    ) as Partial<Part>;
    newest.current = made;
    putPartHere(made);
    // A new part waits for its first words or photo.
    if (!fresh || !isEmpty(made)) sendLive.current?.(made, changed);
  };
  const [uploading, setUploading] = useState(false);
  const [asking, setAsking] = useState(false);
  const { busy, error, save } = useSave(code, page, nav);
  const dirty = JSON.stringify(part) !== JSON.stringify(start);
  // On a computer the page around it does the asking.
  useLeaveGuard(live ? null : dirty && !busy);
  const photos = usePhotos(code, page, setUploading);
  const [now] = useState(() => Date.now());
  // While a look is on, its banner stands in for the shop's own.
  const cover =
    part.kind === "banner"
      ? LOOK_KEYS.find((k) => {
          const l = page.looks[k];
          return l && Date.parse(l.from) <= now && Date.parse(l.until) > now;
        })
      : undefined;
  const done = () =>
    void save((doc) => ({
      ...doc,
      // Filling an empty part is asking for it to be shown.
      parts: putPart(doc.parts, { ...part, on: part.on || isEmpty(start) }),
    }));
  const removable = !fresh && (part.kind === "collection" || part.kind === "banner");

  return (
    <div className="app own" style={{ paddingBottom: 120 }}>
      <PageTitle text={partLabel(start)} />
      {(error ?? photos.error) && <Notice text={(error ?? photos.error)!} error />}

      {cover && <Notice text={p.lookCovers(p.look[cover], dayOf(page.looks[cover]!.until))} />}
      {part.kind === "line" && (
        <div className="fqs fq-tight">
          <Field label={p.lineText} htmlFor="p-line">
            <input
              id="p-line"
              className="fq-in"
              value={part.text}
              maxLength={80}
              placeholder={p.lineHint}
              onChange={(e) => setPart({ ...part, text: e.target.value })}
            />
          </Field>
        </div>
      )}

      {part.kind === "banner" && (
        <>
          <BannerFields
            code={code}
            page={page}
            value={part}
            onChange={(v) => setPart((old) => ({ ...old, ...v }) as Part)}
            photos={photos}
            uploading={uploading}
          />
          <Dates
            from={part.from}
            until={part.until}
            onChange={(d) => setPart({ ...part, ...d })}
            note={p.datesNote}
            canClear
          />
        </>
      )}

      {part.kind === "collection" && (
        <>
          <div className="fqs fq-tight">
            <Field label={p.title} htmlFor="p-title">
              <input
                id="p-title"
                className="fq-in"
                value={part.title}
                maxLength={40}
                placeholder={p.collectionHint}
                onChange={(e) => setPart({ ...part, title: e.target.value })}
              />
            </Field>
          </div>
          <ItemsField
            code={code}
            saved={fresh ? null : part.id}
            ids={part.items}
            onChange={(items) => setPart({ ...part, items })}
          />
        </>
      )}

      {part.kind === "faq" && (
        <FaqFields value={part.items} onChange={(items) => setPart({ ...part, items })} />
      )}

      {part.kind === "about" && (
        <>
          {part.photo && <img className="front-about" src={photos.url(part.photo)} alt="" />}
          <div className="fqs fq-tight">
            <Field label={p.aboutText} htmlFor="p-about">
              <textarea
                id="p-about"
                className="fq-in"
                rows={6}
                value={part.text}
                maxLength={1000}
                placeholder={p.aboutHint}
                onChange={(e) => setPart({ ...part, text: e.target.value })}
              />
            </Field>
          </div>
          <PhotoRows
            has={Boolean(part.photo)}
            busy={uploading}
            onPick={(f) => void photos.pick(f, (photo) => setPart((x) => ({ ...x, photo }) as Part))}
            onRemove={() => setPart({ ...part, photo: null })}
          />
        </>
      )}

      {removable && (
        <div className="g">
          <button className="it" disabled={busy} onClick={() => setAsking(true)}>
            <span style={{ color: "var(--red)" }}>{p.removePart}</span>
          </button>
        </div>
      )}
      {!live && (
        <div className="bar">
          <button className="pill blue" disabled={busy || uploading || isEmpty(part)} onClick={done}>
            {busy ? p.saving : p.save}
          </button>
        </div>
      )}
      {asking && (
        <Ask
          text={p.removePartAsk(partLabel(start))}
          yes={p.remove}
          no={p.keep}
          busy={busy}
          onYes={() => (live ? live.remove() : void save((doc) => dropPart(doc, start.id)))}
          onNo={() => setAsking(false)}
        />
      )}
    </div>
  );
}

/** Photos just sent have no address yet: they are shown from the phone. */
function usePhotos(code: string, page: PageEditor, setUploading: (on: boolean) => void) {
  const [fresh, setFresh] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  return {
    error,
    url: (key: string | null) => (key ? (fresh[key] ?? page.photos[key] ?? undefined) : undefined),
    pick: async (file: File, put: (key: string) => void) => {
      setUploading(true);
      setError(null);
      try {
        const up = await uploadPagePhoto(code, file);
        setFresh((f) => ({ ...f, [up.key]: up.preview }));
        put(up.key);
      } catch (e) {
        hapticNotify("error");
        setError(words(e));
      } finally {
        setUploading(false);
      }
    },
  };
}

function PhotoRows({
  has,
  busy,
  onPick,
  onRemove,
}: {
  has: boolean;
  busy: boolean;
  onPick: (f: File) => void;
  onRemove: () => void;
}) {
  const p = tp();
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className="g">
      <input
        ref={file}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onPick(f);
          e.target.value = "";
        }}
      />
      <button className="it" disabled={busy} onClick={() => file.current?.click()}>
        <span className="a-ink">{busy ? t().uploading : has ? p.changePhoto : p.addPhoto}</span>
      </button>
      {has && (
        <button className="it" disabled={busy} onClick={onRemove}>
          <span style={{ color: "var(--red)" }}>{p.removePhoto}</span>
        </button>
      )}
    </div>
  );
}

/** A banner's photo, words and where it leads; the same for a holiday look. */
function BannerFields({
  code,
  page,
  value,
  onChange,
  photos,
  uploading,
}: {
  code: string;
  page: PageEditor;
  value: BannerWords;
  onChange: (v: Partial<BannerWords>) => void;
  photos: ReturnType<typeof usePhotos>;
  uploading: boolean;
}) {
  const p = tp();
  // The photo arrives later: it must not bring back the words as they were when it was picked.
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });
  return (
    <>
      <Banner photo={photos.url(value.photo) ?? null} title={value.title} sub={value.sub} />
      <PhotoRows
        has={Boolean(value.photo)}
        busy={uploading}
        onPick={(f) => void photos.pick(f, (photo) => latest.current({ photo }))}
        onRemove={() => onChange({ photo: null })}
      />
      {!value.photo && <p className="foot">{p.photoNote}</p>}
      <div className="gl">{p.words}</div>
      <div className="fqs fq-tight">
        <Field label={p.title} htmlFor="p-title">
          <input
            id="p-title"
            className="fq-in"
            value={value.title}
            maxLength={60}
            placeholder={p.titleHint}
            onChange={(e) => onChange({ title: e.target.value })}
          />
        </Field>
        <Field label={p.sub} optional htmlFor="p-sub">
          <input
            id="p-sub"
            className="fq-in"
            value={value.sub}
            maxLength={90}
            placeholder={p.subHint}
            onChange={(e) => onChange({ sub: e.target.value })}
          />
        </Field>
      </div>
      <div className="gl">{p.whenTapped}</div>
      <OpensField code={code} page={page} value={value.opens} onPick={(opens) => onChange({ opens })} />
    </>
  );
}

function Dates({
  from,
  until,
  onChange,
  note,
  canClear,
}: {
  from: string | null;
  until: string | null;
  onChange: (d: { from?: string | null; until?: string | null }) => void;
  note: string;
  canClear?: boolean;
}) {
  const p = tp();
  const box = (k: "from" | "until", v: string | null) => (
    <label className="it">
      <span>{p[k]}</span>
      {v ? null : <em>{p.always}</em>}
      <input
        className={`daybox${v ? "" : " empty"}`}
        type="datetime-local"
        aria-label={p[k]}
        value={toBox(v)}
        onChange={(e) => {
          const at = fromBox(e.target.value);
          if (at || canClear) onChange({ [k]: at });
        }}
      />
    </label>
  );
  return (
    <>
      <div className="gl">{p.whenShown}</div>
      <div className="g">
        {box("from", from)}
        {box("until", until)}
        {canClear && (from || until) && (
          <button className="it" onClick={() => onChange({ from: null, until: null })}>
            <span className="a-ink">{p.clearDates}</span>
          </button>
        )}
      </div>
      <p className="foot">{note}</p>
    </>
  );
}

function FaqFields({
  value,
  onChange,
}: {
  value: Array<{ q: string; a: string }>;
  onChange: (v: Array<{ q: string; a: string }>) => void;
}) {
  const p = tp();
  const list = value.length ? value : [{ q: "", a: "" }];
  const set = (n: number, v: Partial<{ q: string; a: string }>) =>
    onChange(list.map((x, i) => (i === n ? { ...x, ...v } : x)));
  return (
    <>
      {list.map((x, n) => (
        <div className="fqs fq-tight" key={n}>
          <Field label={p.question(n + 1)} htmlFor={`p-q${n}`}>
            <input
              id={`p-q${n}`}
              className="fq-in"
              value={x.q}
              maxLength={120}
              placeholder={p.questionHint}
              onChange={(e) => set(n, { q: e.target.value })}
            />
          </Field>
          <Field label={p.answer} htmlFor={`p-a${n}`}>
            <textarea
              id={`p-a${n}`}
              className="fq-in"
              rows={2}
              value={x.a}
              maxLength={600}
              onChange={(e) => set(n, { a: e.target.value })}
            />
          </Field>
          {list.length > 1 && (
            <button className="lnk red faq-x" onClick={() => onChange(list.filter((_, i) => i !== n))}>
              {p.removeQuestion}
            </button>
          )}
        </div>
      ))}
      {list.length < 10 && (
        <div className="g">
          <button className="it" onClick={() => onChange([...list, { q: "", a: "" }])}>
            <span className="a-ink">+ {p.addQuestion}</span>
          </button>
        </div>
      )}
    </>
  );
}

// ── Choosing items, and where a banner leads ────────────────

/** Where a banner leads: one of the page's own lists, a category, or one item. */
function OpensField({
  code,
  page,
  value,
  onPick,
}: {
  code: string;
  page: PageEditor;
  value: Opens;
  onPick: (o: Opens) => void;
}) {
  const p = tp();
  const [open, setOpen] = useState<"list" | "item" | null>(null);
  const setup = useLoad(() => api<CatalogueSetup>(`/manage/${code}/catalogue`), [code]);
  const [itemName, setItemName] = useState<string | null>(null);
  const productId = value?.to === "product" ? value.id : null;
  const item = useLoad(
    () =>
      productId
        ? api<{ name: string }>(`/manage/${code}/products/${productId}`).then((x) => x.name)
        : Promise.resolve(null),
    [code, productId],
  );
  const lists = page.parts.filter((x) => x.kind === "collection" || x.kind === "new" || x.kind === "best");
  const cats = setup.data?.categories ?? [];
  const part = value?.to === "part" ? page.parts.find((x) => x.id === value.id) : undefined;
  const says =
    value?.to === "part"
      ? part && partLabel(part)
      : value?.to === "category"
        ? cats.find((c) => c.id === value.id)?.name
        : value
          ? (itemName ?? item.data ?? p.opensItem)
          : p.opensNothing;
  const choose = (o: Opens) => {
    onPick(o);
    setOpen(null);
  };
  const line = (key: string, label: string, o: Opens) => (
    <button
      key={key}
      className="it"
      aria-pressed={JSON.stringify(o) === JSON.stringify(value)}
      onClick={() => choose(o)}
    >
      <span>{label}</span>
      {JSON.stringify(o) === JSON.stringify(value) && (
        <i className="a-ink tick">
          <Icon name="check" size={20} />
        </i>
      )}
    </button>
  );
  return (
    <>
      <div className="g">
        <Row label={p.opens} value={says ?? p.opensNothing} onClick={() => setOpen("list")} />
      </div>
      {open === "list" && (
        <Sheet title={p.opens} onClose={() => setOpen(null)}>
          <div className="scrolls">
            <div className="g">{line("none", p.opensNothing, null)}</div>
            <div className="gl">{p.opensParts}</div>
            <div className="g">{lists.map((x) => line(x.id, partLabel(x), { to: "part", id: x.id }))}</div>
            {cats.length > 1 && (
              <>
                <div className="gl">{p.opensCategories}</div>
                <div className="g">
                  {cats.map((c) => line(`c${c.id}`, c.name, { to: "category", id: c.id }))}
                </div>
              </>
            )}
            <div className="g">
              <Row label={`${p.opensItem}…`} onClick={() => setOpen("item")} />
            </div>
          </div>
        </Sheet>
      )}
      {open === "item" && (
        <ItemPicker
          code={code}
          chosen={productId ? [productId] : []}
          onClose={() => setOpen(null)}
          onToggle={(x) => {
            setItemName(x.name);
            choose({ to: "product", id: x.publicId });
          }}
        />
      )}
    </>
  );
}

/** What is known of an item: enough for one row. */
type Known = Record<string, { name: string; photo: string | null; price: number | null }>;
const MAX_ITEMS = 24;

function ItemsField({
  code,
  saved,
  ids,
  onChange,
}: {
  code: string;
  /** The part as it is on the server, whose items have names there; null for a new one. */
  saved: string | null;
  ids: string[];
  onChange: (ids: string[]) => void;
}) {
  const p = tp();
  const [picked, setPicked] = useState<Known>({});
  const [open, setOpen] = useState(false);
  const before = useLoad(
    () =>
      saved
        ? api<{ items: ProductCard[] }>(`/manage/${code}/page/items/${saved}`)
        : Promise.resolve({ items: [] as ProductCard[] }),
    [code, saved],
  );
  const known: Known = { ...picked };
  for (const i of before.data?.items ?? [])
    known[i.publicId] ??= { name: i.name, photo: i.photo, price: i.priceFrom };
  return (
    <>
      <div className="gl">{p.items}</div>
      <div className="g">
        {ids.map((id) => {
          const i = known[id];
          return (
            <div className="it tall" key={id}>
              <div className="minipic">
                <ProductArt src={i?.photo ?? null} type="general" size={22} />
              </div>
              <span>
                {i?.name ?? (before.data ? p.itemGone : "…")}
                {i?.price != null && <small className="sub">{etb(i.price)}</small>}
              </span>
              <button
                className="rowx"
                aria-label={`${p.remove}: ${i?.name ?? p.itemGone}`}
                onClick={() => onChange(ids.filter((x) => x !== id))}
              >
                ×
              </button>
            </div>
          );
        })}
        {ids.length < MAX_ITEMS && (
          <button className="it" onClick={() => setOpen(true)}>
            <span className="a-ink">+ {p.addItems}</span>
          </button>
        )}
      </div>
      {open && (
        <ItemPicker
          code={code}
          chosen={ids}
          max={MAX_ITEMS}
          onClose={() => setOpen(false)}
          onToggle={(x) => {
            setPicked((k) => ({ ...k, [x.publicId]: { name: x.name, photo: x.photo, price: x.priceFrom } }));
            onChange(ids.includes(x.publicId) ? ids.filter((i) => i !== x.publicId) : [...ids, x.publicId]);
          }}
        />
      )}
    </>
  );
}

function ItemPicker({
  code,
  chosen,
  max,
  onToggle,
  onClose,
}: {
  code: string;
  chosen: string[];
  /** Several may be chosen, up to this many; without it the first tap is the answer. */
  max?: number;
  onToggle: (x: ManageProductRow) => void;
  onClose: () => void;
}) {
  const p = tp();
  const [q, setQ] = useState("");
  const typed = useDebounced(q.trim());
  const list = useLoad(() => {
    const params = new URLSearchParams({ status: "active" });
    if (typed) params.set("q", typed);
    return api<{ products: ManageProductRow[] }>(`/manage/${code}/products?${params}`);
  }, [code, typed]);
  return (
    <Sheet title={p.chooseItem} onClose={onClose}>
      <label className="search">
        <Icon name="search" size={18} />
        <input value={q} placeholder={p.findItem} maxLength={60} onChange={(e) => setQ(e.target.value)} />
      </label>
      <div className="scrolls">
        {list.error ? (
          <Failed text={list.error} retry={list.reload} />
        ) : !list.data ? (
          <Loading />
        ) : list.data.products.length === 0 ? (
          <p className="empty">{t().noResults}</p>
        ) : (
          <div className="g">
            {list.data.products.map((x) => {
              const on = chosen.includes(x.publicId);
              return (
                <button
                  key={x.publicId}
                  className="it tall"
                  aria-pressed={on}
                  disabled={!on && max !== undefined && chosen.length >= max}
                  onClick={() => onToggle(x)}
                >
                  <div className="minipic">
                    <ProductArt src={x.photo} type="general" size={22} />
                  </div>
                  <span>
                    {x.name}
                    {x.priceFrom !== null && <small className="sub">{etb(x.priceFrom)}</small>}
                  </span>
                  {max !== undefined && (
                    <i className={`pickdot${on ? " on" : ""}`}>{on && <Icon name="check" size={16} />}</i>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {max !== undefined && (
        <div className="sheet-done">
          <p>{p.chosenOf(chosen.length, max)}</p>
          <button className="pill blue" onClick={onClose}>
            {p.done}
          </button>
        </div>
      )}
    </Sheet>
  );
}

// ── Holiday looks ───────────────────────────────────────────

export function PageLookView({ code, look, nav }: { code: string; look: LookKey; nav: Nav }) {
  const page = useLoad(() => api<PageEditor>(`/manage/${code}/page`), [code]);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  if (!page.data) return <Loading />;
  return <LookForm code={code} look={look} page={page.data} nav={nav} />;
}

function LookForm({ code, look, page, nav }: { code: string; look: LookKey; page: PageEditor; nav: Nav }) {
  const p = tp();
  const saved = page.looks[look];
  const [start] = useState<Look>(() => {
    const over = saved && Date.parse(saved.until) <= Date.now();
    // Last year's look comes back with the same words and photo, on this year's days.
    if (saved) return over ? { ...saved, ...lookDays(look) } : saved;
    return { photo: null, title: p.lookReady[look], sub: "", opens: null, ...lookDays(look) };
  });
  const [v, setV] = useState(start);
  const [uploading, setUploading] = useState(false);
  const { busy, error, save } = useSave(code, page, nav);
  const photos = usePhotos(code, page, setUploading);
  useLeaveGuard(!busy && JSON.stringify(v) !== JSON.stringify(start));
  return (
    <div className="app own" style={{ paddingBottom: 120 }}>
      <PageTitle text={p.look[look]} />
      {(error ?? photos.error) && <Notice text={(error ?? photos.error)!} error />}
      <LookColours colour={LOOK_COLOUR[look]}>
        <BannerFields
          code={code}
          page={page}
          value={v}
          onChange={(x) => setV((old) => ({ ...old, ...x }))}
          photos={photos}
          uploading={uploading}
        />
      </LookColours>
      <Dates
        from={v.from}
        until={v.until}
        onChange={(d) => setV({ ...v, ...(d as Partial<Look>) })}
        note={`${p.lookColour} ${p.datesNote}`}
      />
      {saved && (
        <div className="g">
          <button
            className="it"
            disabled={busy}
            onClick={() => {
              void save((doc) => {
                const looks = { ...doc.looks };
                delete looks[look];
                return { ...doc, looks };
              });
            }}
          >
            <span style={{ color: "var(--red)" }}>{p.removeLook}</span>
          </button>
        </div>
      )}
      <div className="bar">
        <button
          className="pill blue"
          disabled={busy || uploading || (!v.title.trim() && !v.photo)}
          onClick={() => void save((doc) => ({ ...doc, looks: { ...doc.looks, [look]: v } }))}
        >
          {busy ? p.saving : saved ? p.save : p.useLook}
        </button>
      </div>
    </div>
  );
}

/** Its children in another colour than the shop's (a look, before it is on). */
function LookColours({ colour, children }: { colour: string | null; children: ReactNode }) {
  const theme = useTheme();
  if (!colour) return <>{children}</>;
  const a = accentFor(colour, theme);
  return (
    <div style={{ "--a": a, "--a-ink": textAccent(colour, theme), "--at": tint(a, theme) } as CSSProperties}>
      {children}
    </div>
  );
}

// ── See it first, and "See all" ─────────────────────────────

/** The page as buyers will see it, made from the draft. */
export function PageSeeView({
  code,
  loadShop,
  nav,
}: {
  code: string;
  loadShop: (code: string) => Promise<ShopPage>;
  nav: Nav;
}) {
  const both = useLoad(() => Promise.all([api<PageEditor>(`/manage/${code}/page`), loadShop(code)]), [code]);
  if (both.error && !both.data) return <Failed text={both.error} retry={both.reload} />;
  if (!both.data) return <Loading />;
  const [page, shop] = both.data;
  return (
    <LookColours colour={page.front.accent}>
      <div className="preview-note">{tp().previewNote}</div>
      <ShopView code={code} page={{ ...shop, front: page.front.parts }} loadShop={loadShop} nav={nav} draft />
    </LookColours>
  );
}

/** "See all" of one list on the shop's page. */
export function ShopListView({
  code,
  part,
  draft,
  type,
  nav,
}: {
  code: string;
  part: string;
  draft?: boolean;
  type: string;
  nav: Nav;
}) {
  const p = tp();
  const list = useLoad(
    () =>
      api<{ kind: PartKind; title: string; items: ProductCard[] }>(
        draft ? `/manage/${code}/page/items/${part}` : `/shops/${code}/front/${part}`,
      ),
    [code, part, draft],
  );
  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;
  if (!list.data) return <Loading />;
  const { kind, title, items } = list.data;
  return (
    <div className="app plain">
      <PageTitle
        text={
          kind === "new" ? p.newArrivals : kind === "best" ? p.bestSellers : title || p.partName.collection
        }
      />
      {items.length === 0 ? (
        <p className="empty">{t().noProducts}</p>
      ) : (
        <div className="grid">
          {items.map((i) => (
            <Card
              key={i.publicId}
              p={i}
              type={type}
              onOpen={() => nav.go({ name: "product", code, id: i.publicId })}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Search with a photo (2 Jan 2027, design-renders-2027-01-01-search/3-telegram.png): the camera in
 * the search fields, the photo under a frame, and what shows above the results. The results are the
 * search's own (FindViews.tsx). Nothing of this shows while the switch is off.
 */
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { api } from "../lib/api";
import { MOST_LETTERS, readLook, say, writeLook, type Both } from "../lib/find";
import { t } from "../lib/i18n";
import { tph } from "../lib/i18n-photo";
import { useKeptLoad } from "../lib/load";
import {
  AT_FIRST,
  FRAME_IN,
  inFrame,
  placed,
  rememberPhoto,
  seenPhoto,
  takenPhoto,
  takePhoto,
  within,
  type Lie,
} from "../lib/photo-find";
import { haptic, hapticNotify } from "../lib/telegram";
import { PageTitle } from "./common";

/** Opens the phone's camera and photos. */
function Pick({
  className,
  onPick,
  children,
}: {
  className: string;
  onPick: () => void;
  children: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={typeof children === "string" ? undefined : tph().title}
        onClick={() => {
          haptic();
          input.current?.click();
        }}
      >
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          takePhoto(file);
          onPick();
        }}
      />
    </>
  );
}

/**
 * A search field with the camera at its end, when photo search works now. What it finds is of every
 * shop, so `hidden` keeps it out of a shop that shows no others.
 */
export function PhotoBox({ nav, hidden, children }: { nav: Nav; hidden?: boolean; children: ReactNode }) {
  const on = useKeptLoad("find:photo", () => api<{ on: boolean }>("/find/photo")).data?.on;
  const shown = on && !hidden;
  // The box is there from the start: the field isn't made anew under someone who is typing.
  return (
    <div className={shown ? "pf-box" : "pf-none"}>
      {children}
      {shown && (
        <Pick className="pf-cam" onPick={() => nav.go({ name: "photoSearch" })}>
          <Icon name="camera" size={23} stroke={1.9} />
        </Pick>
      )}
    </div>
  );
}

// ── The photo under the frame ────────────────────────────────

/** What the server looks at is 224 wide: a little more keeps it sharp, and it stays a small request. */
const SENT = 320;
/** The most the server takes, in letters. */
const MOST_SENT = 60_000;

function cut(img: HTMLImageElement, from: { x: number; y: number; side: number }, side: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = side;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, side, side);
  ctx.drawImage(img, from.x, from.y, from.side, from.side, 0, 0, side, side);
  return canvas;
}
const jpeg = (canvas: HTMLCanvasElement, quality = 0.82) => canvas.toDataURL("image/jpeg", quality);

/** For the server. Grass or a pattern takes more room than a plain thing: then a little less sharp. */
function small(img: HTMLImageElement, from: { x: number; y: number; side: number }) {
  const canvas = cut(img, from, SENT);
  const sizes = [0.82, 0.6, 0.35, 0.15].map((q) => () => jpeg(canvas, q).split(",")[1]!);
  for (const make of sizes) {
    const photo = make();
    if (photo.length <= MOST_SENT) return photo;
  }
  return jpeg(cut(img, from, SENT / 2)).split(",")[1]!;
}

export function PhotoSearchView({ nav }: { nav: Nav }) {
  const p = tph();
  const [src, setSrc] = useState(takenPhoto);
  const [lie, setLie] = useState<Lie>(AT_FIRST);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const area = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const o = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    o.observe(el);
    return () => o.disconnect();
  }, [src]);

  const pick = () => {
    setSize(null);
    setLie(AT_FIRST);
    setError("");
    setSrc(takenPhoto());
  };
  const move = (e: PointerEvent) => {
    const all = fingers.current;
    const was = all.get(e.pointerId);
    if (!was || !box || !size) return;
    const now = { x: e.clientX, y: e.clientY };
    const other = [...all].find(([id]) => id !== e.pointerId)?.[1];
    all.set(e.pointerId, now);
    if (!other) {
      setLie((l) => within({ ...l, x: l.x + now.x - was.x, y: l.y + now.y - was.y }, box, size));
      return;
    }
    // Two fingers: bigger or smaller, around the middle of the box.
    const apart = (a: { x: number; y: number }) => Math.hypot(a.x - other.x, a.y - other.y) || 1;
    const by = apart(now) / apart(was);
    setLie((l) => within({ x: l.x * by, y: l.y * by, zoom: l.zoom * by }, box, size));
  };
  const lift = (e: PointerEvent) => void fingers.current.delete(e.pointerId);

  const find = async () => {
    if (!img.current || !box || !size) return;
    haptic();
    setBusy(true);
    setError("");
    try {
      const part = inFrame(lie, box, size);
      const r = await api<{ v: string; category: { key: string; label: Both } | null }>("/find/photo", {
        body: { photo: small(img.current, part) },
        timeoutMs: 45_000,
      });
      rememberPhoto(r.v, { thumb: jpeg(cut(img.current, part, 160)), category: r.category });
      nav.replace({
        name: "marketSearch",
        look: writeLook({ v: r.v, tags: r.category ? [`cat:${r.category.key}`] : [] }),
      });
    } catch (e) {
      hapticNotify("error");
      setError(e instanceof Error ? e.message : t().errSomething);
      setBusy(false);
    }
  };

  const at = box && size ? placed(lie, box, size) : null;
  return (
    <div className="app plain pf">
      <PageTitle text={p.title} />
      {src ? (
        <div
          className="pf-photo"
          ref={area}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          }}
          onPointerMove={move}
          onPointerUp={lift}
          onPointerCancel={lift}
        >
          <img
            ref={img}
            src={src}
            alt=""
            draggable={false}
            style={at ?? { visibility: "hidden" }}
            onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            onError={() => setError(p.unreadable)}
          />
          {at && <i style={{ left: box!.w * FRAME_IN, right: box!.w * FRAME_IN, top: box!.w * FRAME_IN }} />}
        </div>
      ) : (
        <div className="pf-photo none">
          <Icon name="camera" size={54} stroke={1.4} />
        </div>
      )}
      <p className={`pf-say${error ? " red-text" : ""}`} role={error ? "alert" : undefined}>
        {error || (src ? p.frame : p.private)}
      </p>
      <div className="pf-acts">
        {src && (
          <button className="pill blue" disabled={busy || !at} onClick={() => void find()}>
            {busy ? p.finding : p.find}
          </button>
        )}
        <Pick className={`pill ${src ? "grey" : "blue"}`} onPick={pick}>
          {src ? p.another : p.choose}
        </Pick>
      </div>
      {src && <p className="pf-foot">{p.private}</p>}
    </div>
  );
}

// ── Above the results ────────────────────────────────────────

/** The photo and what it seems to be, over the results (`children`). */
export function PhotoResults({ look: text, nav, children }: { look: string; nav: Nav; children: ReactNode }) {
  const p = tph();
  const look = readLook(text);
  const photo = seenPhoto(look.v);
  const cat = photo?.category;
  const [words, setWords] = useState(look.q);
  const [helping, setHelping] = useState(!!look.q);
  return (
    <div className="app plain find">
      <PageTitle text={p.title} />
      <div className="pf-head">
        <span>
          {photo ? <img src={photo.thumb} alt="" /> : <Icon name="camera" size={34} stroke={1.5} />}
        </span>
        <div>
          <b>{cat && look.tags.includes(`cat:${cat.key}`) ? p.looksLike(say(cat.label)) : p.alike}</b>
          {!helping && <button onClick={() => setHelping(true)}>{p.help}</button>}
        </div>
      </div>
      {helping && (
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            (document.activeElement as HTMLElement | null)?.blur();
            nav.replace({ name: "marketSearch", look: writeLook({ ...look, q: words, exact: false }) });
          }}
        >
          <label className="sf">
            <Icon name="search" size={19} stroke={2} />
            <input
              value={words}
              onChange={(e) => setWords(e.target.value)}
              placeholder={p.word}
              aria-label={p.help}
              enterKeyHint="search"
              autoComplete="off"
              autoFocus={!look.q}
              maxLength={MOST_LETTERS}
            />
          </label>
        </form>
      )}
      {children}
    </div>
  );
}

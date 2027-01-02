/** Search with a photo: which part of it is inside the frame, and what was found out about it. */
import type { Both } from "./find";

/** How the photo lies under the frame: moved (in px) from the middle, and how much bigger. */
export interface Lie {
  x: number;
  y: number;
  zoom: number;
}
export const AT_FIRST: Lie = { x: 0, y: 0, zoom: 1 };
const MOST_ZOOM = 6;

interface Size {
  w: number;
  h: number;
}
/** The frame is a square near the top of the box, as wide as the box but for this much at each side. */
export const FRAME_IN = 0.035;

/** Screen px per photo px when the photo just covers the box. */
const cover = (box: Size, photo: Size) => Math.max(box.w / photo.w, box.h / photo.h);

/** The same, but never past the photo's edge: the box is always full. */
export function within(lie: Lie, box: Size, photo: Size): Lie {
  const zoom = Math.min(MOST_ZOOM, Math.max(1, lie.zoom));
  const by = cover(box, photo) * zoom;
  const most = { x: (photo.w * by - box.w) / 2, y: (photo.h * by - box.h) / 2 };
  const keep = (v: number, m: number) => Math.min(Math.max(0, m), Math.max(-Math.max(0, m), v));
  return { x: keep(lie.x, most.x), y: keep(lie.y, most.y), zoom };
}

/** Where the photo is drawn in the box. */
export function placed(lie: Lie, box: Size, photo: Size) {
  const by = cover(box, photo) * lie.zoom;
  const [w, h] = [photo.w * by, photo.h * by];
  return { left: (box.w - w) / 2 + lie.x, top: (box.h - h) / 2 + lie.y, width: w, height: h };
}

/** The square of the photo, in its own px, that is inside the frame. */
export function inFrame(lie: Lie, box: Size, photo: Size) {
  const p = placed(lie, box, photo);
  const by = p.width / photo.w;
  const edge = box.w * FRAME_IN;
  return { x: (edge - p.left) / by, y: (edge - p.top) / by, side: (box.w - 2 * edge) / by };
}

// ── For this visit only: the photo just taken, and those already searched with ──

let taken: string | null = null;
/** Its address inside this page; the one before it is let go. */
export function takePhoto(f: File) {
  if (taken) URL.revokeObjectURL(taken);
  taken = URL.createObjectURL(f);
}
export const takenPhoto = () => taken;

interface Seen {
  /** A small copy, to show above the results. */
  thumb: string;
  category: { key: string; label: Both } | null;
}
const seen = new Map<string, Seen>();
export function rememberPhoto(v: string, s: Seen) {
  seen.set(v, s);
  for (const old of seen.keys()) {
    if (seen.size <= 10) break;
    seen.delete(old);
  }
}
export const seenPhoto = (v: string | null) => (v && seen.get(v)) || null;

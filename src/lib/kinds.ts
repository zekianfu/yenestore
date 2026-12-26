import { useSyncExternalStore } from "react";
import { api } from "./api";
import { language } from "./i18n";

/**
 * Shop kinds (kinds.png): what a shop sells. They come from the server (/v1/kinds) because the
 * super admin can add and edit them; loaded once and kept for the session.
 */
export interface KindField {
  key: string;
  label: string;
  labelAm: string;
  choices?: string[];
}
export type PriceUnit = "item" | "day" | "month";
export interface ShopKind {
  key: string;
  name: { en: string; am: string };
  note: { en: string; am: string };
  icon: string;
  colour: string;
  /** "order": cart and cash on delivery. "ask": buyers call or send a request (cars, houses). */
  mode: "order" | "ask";
  units: PriceUnit[];
  /** What a request asks for: nothing, a first and last day (rentals), or a visit day. */
  dates: "none" | "range" | "day";
  fields: KindField[];
  options: string[];
  suggestions: Record<string, string[]>;
  signup: boolean;
}

let kinds: ShopKind[] | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

/** Loads the kinds (once; again after a failure). Safe to call many times. */
export function loadKinds(force = false): Promise<void> {
  if (loading && !force) return loading;
  loading = api<{ kinds: ShopKind[] }>("/kinds")
    .then((r) => {
      kinds = r.kinds;
      listeners.forEach((l) => l());
    })
    .catch(() => {
      loading = null; // tried again by the next page that needs them
    });
  return loading;
}

function subscribe(l: () => void) {
  listeners.add(l);
  if (!kinds) void loadKinds();
  return () => listeners.delete(l);
}

/** Every kind, or null while they load. */
export function useKinds(): ShopKind[] | null {
  return useSyncExternalStore(subscribe, () => kinds);
}

/** The list is passed in by pages (from useKinds), so they show again once the kinds load. */
type List = ShopKind[] | null | undefined;
export function kindFor(key: string | null | undefined, list: List = kinds): ShopKind | undefined {
  return key ? (list ?? kinds)?.find((k) => k.key === key) : undefined;
}

const pretty = (key: string) => key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, " ");

/** The kind's name in the chosen language ("Cars for sale" / "የሚሸጡ መኪናዎች"). */
export function kindName(key: string | null | undefined, list?: List): string {
  if (!key) return "";
  const k = kindFor(key, list);
  if (!k) return pretty(key);
  return language() === "am" ? k.name.am : k.name.en;
}
export function kindNote(k: ShopKind): string {
  return language() === "am" ? k.note.am : k.note.en;
}
export function kindIcon(key: string | null | undefined, list?: List): string {
  return kindFor(key, list)?.icon ?? (key === "phones" ? "device" : key === "clothes" ? "shirt" : "box");
}
export function kindColour(key: string | null | undefined, list?: List): string {
  return kindFor(key, list)?.colour ?? "#8E8E93";
}
export function fieldLabel(f: KindField): string {
  return language() === "am" ? f.labelAm : f.label;
}
/** For tests: set the kinds without the server. */
export function setKindsForTest(list: ShopKind[] | null) {
  kinds = list;
  loading = list ? Promise.resolve() : null;
  listeners.forEach((l) => l());
}

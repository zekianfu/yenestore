import { useEffect, useSyncExternalStore } from "react";
import { api, type MarketItem } from "./api";

/** An item on the Saved page: its card, and what changed since it was saved. */
export interface SavedItem extends MarketItem {
  wasSantim: number;
  /** 0 = sold out, 1 to 3 = that many left, null = enough. */
  left: number | null;
  /** The version to put in the cart when there is only one to choose. */
  only: { id: number; options: string[] } | null;
  wantBack: boolean;
}

/**
 * Which items this person saved, kept once for the whole app so a heart is right at once wherever
 * the item shows. Null until the first answer: no heart shows before that, or while it is off.
 */
let keys: Set<string> | null = null;
let asked = false;
const listeners = new Set<() => void>();
const keyOf = (code: string, id: string) => `${code}/${id}`;

const put = (next: Set<string> | null) => {
  keys = next;
  for (const l of listeners) l();
};

async function load() {
  if (asked) return;
  asked = true;
  try {
    const r = await api<{ on: boolean; saved: string[] }>("/saved/keys");
    put(r.on ? new Set(r.saved) : null);
  } catch {
    asked = false; // the next page with a heart tries again
  }
}

/** True or false once known; null while hearts can't show. */
export function useSaved(code: string, id: string): boolean | null {
  useEffect(() => void load(), []);
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => (keys ? keys.has(keyOf(code, id)) : null),
  );
}

/** The heart changes at once and goes back if the server says no. */
export async function setSaved(code: string, id: string, on: boolean): Promise<void> {
  const change = (add: boolean) => {
    const next = new Set(keys);
    if (add) next.add(keyOf(code, id));
    else next.delete(keyOf(code, id));
    put(next);
  };
  change(on);
  try {
    await api(`/saved/${code}/${id}`, { method: on ? "PUT" : "DELETE" });
  } catch (err) {
    change(!on);
    throw err;
  }
}

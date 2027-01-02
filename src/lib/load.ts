import { dateLocale, t } from "./i18n";
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { offFeatures } from "./api";

/** Loads data for a view, with a retry when it fails. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(0);
  // Bumped when the page sets the data itself (after a tap): a load that began before is older
  // than that answer, so it is dropped instead of putting the old state back.
  const own = useRef(0);
  useEffect(() => {
    let alive = true;
    const startedAt = own.current;
    load()
      .then((d) => {
        if (!alive || own.current !== startedAt) return;
        setData(d);
        setError(null);
      })
      // An error without words (or not an Error at all) still ends the loading, with a general message.
      .catch((e: unknown) => {
        if (!alive) return;
        const words = e instanceof Error ? e.message : "";
        setError(words || t().errSomething);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  // A page that failed while offline loads again by itself once the connection is back.
  useEffect(() => {
    if (!error) return;
    const back = () => setN((x) => x + 1);
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, [error]);
  const setOwn: Dispatch<SetStateAction<T | null>> = (d) => {
    own.current += 1;
    setData(d);
  };
  return { data, error, reload: () => setN((x) => x + 1), setData: setOwn };
}

const shownBefore = new Map<string, unknown>();
/**
 * The same, for lists many people see alike: what they were last time shows at once, and is replaced
 * when the new answer comes. In memory only.
 */
export function useKeptLoad<T>(key: string, load: () => Promise<T>) {
  const r = useLoad(async () => {
    const d = await load();
    shownBefore.set(key, d);
    return d;
  }, [key]);
  return { ...r, data: r.data ?? (shownBefore.get(key) as T | undefined) ?? null };
}

/**
 * Reloads every few seconds while the app is on screen. Nothing is fetched while Telegram has the
 * app in the background, and it loads once at once when the person comes back.
 */
export function useRefresh(reload: () => void, everyMs: number) {
  const latest = useRef(reload);
  useEffect(() => {
    latest.current = reload;
  });
  useEffect(() => {
    const id = setInterval(() => {
      if (!document.hidden) latest.current();
    }, everyMs);
    const back = () => {
      if (!document.hidden) latest.current();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", back);
    };
  }, [everyMs]);
}

/** "Mon 24 Dec, 14:05" in Addis Ababa time. */
export function when(iso: string): string {
  return new Date(iso).toLocaleString(dateLocale(), {
    timeZone: "Africa/Addis_Ababa",
    hourCycle: "h23",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** A step's time, as picture 1 shows it: "Today 14:32", else "24 Dec 14:32" (Addis Ababa). */
export function stepTime(iso: string, now: Date = new Date()): string {
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Africa/Addis_Ababa" });
  const d = new Date(iso);
  const time = d.toLocaleTimeString(dateLocale(), {
    timeZone: "Africa/Addis_Ababa",
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  });
  if (day(d) === day(now)) return `${t().today} ${time}`;
  const date = d.toLocaleDateString(dateLocale(), {
    timeZone: "Africa/Addis_Ababa",
    day: "numeric",
    month: "short",
  });
  return `${date} ${time}`;
}

/** Whole features switched off right now ("ordering", "signups", …); empty until known. */
export function useOffFeatures(): Set<string> {
  const off = useLoad(offFeatures, []);
  return off.data ?? EMPTY;
}
const EMPTY = new Set<string>();

/** What to tell a person about a failed tap. */
export const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : t().errSomething);

/** The colour of an order's step in a list. */
export const orderChip = (s: string) =>
  s === "delivered" ? "ok" : s === "cancelled" ? "no" : s === "new" ? "wa" : "ac";

/** The value once it has stopped changing for a moment (a search box, sent once typing pauses). */
export function useDebounced(value: string, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

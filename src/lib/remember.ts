import { useCallback, useState } from "react";

/**
 * State that survives leaving a page and coming back (Back, or another tab and back again),
 * for search words, filters and tabs. Kept in memory only for this visit of the app, never
 * saved on the phone, so nothing personal stays after the app is closed.
 */
const saved = new Map<string, unknown>();

export function useRemembered<T>(key: string, initial: T): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => (saved.has(key) ? (saved.get(key) as T) : initial));
  const set = useCallback(
    (next: T) => {
      saved.set(key, next);
      setValue(next);
    },
    [key],
  );
  return [value, set];
}

/** For tests. */
export function forgetRemembered() {
  saved.clear();
}

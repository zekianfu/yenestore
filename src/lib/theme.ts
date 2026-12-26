import { useSyncExternalStore } from "react";
import {
  onTelegramTheme,
  setTelegramColour,
  startTelegram,
  storageGet,
  storageSet,
  telegramIsDark,
} from "./telegram";

/**
 * Light or dark look (approved design, 25 Dec): Automatic follows Telegram's own setting (the
 * phone's, outside Telegram); a person can also fix it to Light or Dark under ☰ → Appearance.
 * The choice is kept on the phone and in Telegram's storage. styles.css holds both palettes
 * (:root and :root[data-theme="dark"]).
 */
export type ThemeChoice = "auto" | "light" | "dark";
export type Theme = "light" | "dark";

const KEY = "yene.theme";
const PAGE: Record<Theme, `#${string}`> = { light: "#ffffff", dark: "#000000" };

let choice: ThemeChoice = readSaved();
let pickedHere = false;
let current: Theme = "light";
const listeners = new Set<() => void>();

function isChoice(v: unknown): v is ThemeChoice {
  return v === "auto" || v === "light" || v === "dark";
}

function readSaved(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return isChoice(v) ? v : "auto";
  } catch {
    return "auto";
  }
}

/** What Automatic means right now: Telegram's theme, or the phone's outside Telegram. */
function systemTheme(): Theme {
  const tg = telegramIsDark();
  if (tg !== null) return tg ? "dark" : "light";
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function resolveTheme(c: ThemeChoice, system: Theme): Theme {
  return c === "auto" ? system : c;
}

function apply() {
  const next = resolveTheme(choice, systemTheme());
  current = next;
  document.documentElement.dataset.theme = next;
  document.documentElement.style.colorScheme = next;
  setTelegramColour(barHold ?? PAGE[next]);
  // The browser's own bar outside Telegram.
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", PAGE[next]);
  for (const fn of listeners) fn();
}

let started = false;
/** A colour Telegram's bars keep while something covers the page (the splash), or null. */
let barHold: `#${string}` | null = null;

/** Holds Telegram's bars at one colour (the splash), or gives them back to the theme (null). */
export function holdBarColour(hex: `#${string}` | null) {
  barHold = hex;
  setTelegramColour(hex ?? PAGE[current]);
}

/** Called once before the app draws, so the first frame already has the right colours. */
export function startTheme() {
  if (started) return;
  started = true;
  startTelegram();
  apply();
  onTelegramTheme(apply);
  try {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", apply);
  } catch {
    // Old browsers: Automatic is read again on the next start.
  }
  // The choice made on another phone (Telegram's storage) wins over this phone's copy.
  void storageGet(KEY).then((v) => {
    if (!pickedHere && isChoice(v) && v !== choice) {
      choice = v;
      try {
        localStorage.setItem(KEY, v);
      } catch {
        // The cloud copy still applies on the next start.
      }
      apply();
    }
  });
}

export function themeChoice(): ThemeChoice {
  return choice;
}

export function setThemeChoice(c: ThemeChoice) {
  pickedHere = true;
  choice = c;
  void storageSet(KEY, c);
  apply();
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The look in use now; components drawing colours in code redraw when it changes. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, () => current);
}

/** The person's choice (for the Appearance page). */
export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribe, () => choice);
}

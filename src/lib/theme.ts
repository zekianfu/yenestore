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
  markTone();
  tone = readTone();
  paintBars();
  // The browser's own bar outside Telegram.
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", PAGE[next]);
  for (const fn of listeners) fn();
}

let started = false;
/** A colour Telegram's bars keep while something covers the page (the splash), or null. */
let barHold: `#${string}` | null = null;
/** The page's own colour when it isn't the plain one (the grey of grouped pages), or null. */
let tone: `#${string}` | null = null;

/** The grey page colour styles.css gives grouped pages (iOS 18 look), read from the body. */
function readTone(): `#${string}` | null {
  try {
    const m = getComputedStyle(document.body).backgroundColor.match(
      /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/,
    );
    if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return null;
    const hex = (n: string | undefined) =>
      Number(n ?? 0)
        .toString(16)
        .padStart(2, "0");
    return `#${hex(m[1])}${hex(m[2])}${hex(m[3])}`;
  } catch {
    return null;
  }
}

/** The app's own bottom bar (a page's action bar or a tab bar) is showing. */
const hasBottomBar = () => document.querySelector(".page .bar, .page .tab, .app .bar, .app .tab") !== null;

/** Telegram's header follows the page; its bottom bar follows the app's own bottom bar when one shows. */
function paintBars() {
  const top = barHold ?? tone ?? PAGE[current];
  setTelegramColour(top, barHold ?? (hasBottomBar() ? PAGE[current] : top));
}

/**
 * Marks the page as grouped (grey) on the <html> element. While a page only shows its loading
 * skeleton the mark stays as it was, so going from one grey page to the next doesn't flash white
 * (styles.css keeps a skeleton page grey under :root[data-tone="grouped"]).
 */
function markTone() {
  try {
    // Buyer showcase pages are always white, even while they load.
    if (document.querySelector(".app.plain") !== null) {
      delete document.documentElement.dataset.tone;
      return;
    }
    const grouped = document.querySelector(".app:not(.plain) :is(.g, .fq, .stats, .empty)") !== null;
    const loading = !grouped && document.querySelector(".skel") !== null;
    if (loading) return;
    if (grouped) document.documentElement.dataset.tone = "grouped";
    else delete document.documentElement.dataset.tone;
  } catch {
    // Without it a page may flash white while it loads.
  }
}

/** Keeps Telegram's header in the page's colour as pages change between grey and white. */
function watchTone() {
  let queued = false;
  let lastBottom = "";
  const check = () => {
    queued = false;
    markTone();
    const next = readTone();
    const bottom = String(hasBottomBar());
    if (next === tone && bottom === lastBottom) return;
    tone = next;
    lastBottom = bottom;
    paintBars();
  };
  try {
    new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(check);
    }).observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class"],
    });
  } catch {
    // Without it Telegram's bars keep the plain page colour.
  }
}

/** Holds Telegram's bars at one colour (the splash), or gives them back to the theme (null). */
export function holdBarColour(hex: `#${string}` | null) {
  barHold = hex;
  paintBars();
}

/** Called once before the app draws, so the first frame already has the right colours. */
export function startTheme() {
  if (started) return;
  started = true;
  startTelegram();
  apply();
  watchTone();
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

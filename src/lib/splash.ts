import { holdBarColour } from "./theme";

/** How long the splash shows at least, counted from when the page started loading. */
const MIN_MS = 3000;
const SPLASH_BG = "#111111";

/** Telegram's bars match the splash while it shows (called right after startTheme). */
export function startSplash() {
  if (document.getElementById("splash")) holdBarColour(SPLASH_BG);
}

let hiding = false;

/** Fades the splash out once the app is ready (or failed), after at least MIN_MS, then removes it. */
export function hideSplash() {
  const el = document.getElementById("splash");
  if (!el || hiding) return;
  hiding = true;
  window.setTimeout(
    () => {
      el.classList.add("gone");
      window.setTimeout(() => {
        holdBarColour(null);
        el.remove();
      }, 400);
    },
    Math.max(0, MIN_MS - performance.now()),
  );
}

import {
  backButton,
  cloudStorage,
  hapticFeedback,
  init,
  isTMA,
  locationManager,
  miniApp,
  openLink,
  openTelegramLink,
  postEvent,
  requestContactComplete,
  requestWriteAccess,
  retrieveRawInitData,
  shareMessage,
  swipeBehavior,
  themeParams,
} from "@tma.js/sdk-react";

/**
 * Failure-tolerant wrapper around the Telegram Mini Apps SDK (v3), after the LENS Mini App.
 * Every call is guarded: older Telegram clients lack some features, and the app must keep
 * working in a regular browser during development, where none of them exist.
 */
let started: boolean | null = null;

export function startTelegram(): boolean {
  if (started !== null) return started;
  started = safeValue(() => isTMA(), false);
  if (!started) return false;
  try {
    init();
  } catch (err) {
    console.warn("[tma] init failed", err);
    return started;
  }
  safe(() => miniApp.mount());
  safe(() => themeParams.mount());
  // The bar colours follow the app's light or dark look: lib/theme.ts calls setTelegramColour.
  safe(() => backButton.mount());
  safe(() => swipeBehavior.mount());
  safe(() => swipeBehavior.disableVertical());
  safe(() => postEvent("web_app_expand"));
  safe(() => miniApp.ready());
  return started;
}

/** Telegram's own theme is dark (the person's Telegram setting), or null outside Telegram. */
export function telegramIsDark(): boolean | null {
  if (!isInTelegram()) return null;
  // The SDK calls "no background colour" dark; only trust it when Telegram really sent one, so a
  // failed start or an old client falls back to the phone's setting instead of forcing dark.
  return safeValue(
    () => (themeParams.isMounted() && themeParams.bgColor() ? themeParams.isDark() : null),
    null,
  );
}

/** Calls fn when the person switches Telegram between light and dark. */
export function onTelegramTheme(fn: () => void): () => void {
  if (!isInTelegram()) return () => {};
  return safeValue(
    () => themeParams.isDark.sub(() => fn()),
    () => {},
  );
}

/** Telegram's header, background and bottom bar in the app's own page colour. */
export function setTelegramColour(hex: `#${string}`, bottom: `#${string}` = hex) {
  if (!isInTelegram()) return;
  safe(() => miniApp.setHeaderColor(hex));
  safe(() => miniApp.setBgColor(hex));
  safe(() => miniApp.setBottomBarColor(bottom));
}

/** Closes the Mini App (the person opens it again from the chat). */
export function closeApp() {
  safe(() => postEvent("web_app_close"));
}

export function isInTelegram(): boolean {
  return started ?? startTelegram();
}

/** Signed initData for POST /v1/session. Read from the launch URL if the SDK refuses it. */
export function rawInitData(): string | null {
  return safeValue(() => retrieveRawInitData() || null, null) ?? initDataFromUrl();
}

function initDataFromUrl(): string | null {
  for (const source of [window.location.hash.slice(1), window.location.search.slice(1)]) {
    const value = safeValue(() => new URLSearchParams(source).get("tgWebAppData"), null);
    if (value) return value;
  }
  return null;
}

export function showBackButton(onBack: () => void): () => void {
  if (!isInTelegram()) return () => {};
  let off: VoidFunction | undefined;
  safe(() => {
    backButton.show();
    off = backButton.onClick(onBack);
  });
  return () => {
    off?.();
    safe(() => backButton.hide());
  };
}

/** Telegram asks "Close anyway?" before the app is closed while this is on (unsaved changes). */
export function setClosingConfirm(on: boolean) {
  safe(() => postEvent("web_app_setup_closing_behavior", { need_confirmation: on }));
}

export function haptic(style: "light" | "medium" = "light") {
  if (isInTelegram()) safe(() => hapticFeedback.impactOccurred(style));
}

export function hapticNotify(type: "success" | "error" | "warning") {
  if (isInTelegram()) safe(() => hapticFeedback.notificationOccurred(type));
}

/**
 * Asks Telegram to share the phone. Resolves with the signed raw response when the client gives
 * one (the API checks it), "shared" when the person agreed but no response came back (the number
 * still reaches the bot as a contact message), or "denied".
 */
export async function askForPhone(): Promise<{ raw: string } | "shared" | "denied" | "unavailable"> {
  if (!isInTelegram()) return "unavailable";
  try {
    const result = await requestContactComplete();
    return result?.raw ? { raw: result.raw } : "shared";
  } catch (err) {
    const name = (err as { name?: string })?.name ?? "";
    return /AccessDenied/i.test(name) ? "denied" : "shared";
  }
}

/** "Allow Yene Store to message you?" Resolves true when allowed. */
export async function askToMessage(): Promise<boolean> {
  if (!isInTelegram()) return false;
  try {
    return (await requestWriteAccess()) === "allowed";
  } catch {
    return false;
  }
}

/** Telegram's own storage (follows the buyer across devices), falling back to this device. */
export async function storageGet(key: string): Promise<string | null> {
  if (isInTelegram()) {
    try {
      const v = await cloudStorage.getItem(key);
      if (typeof v === "string" && v) return v;
    } catch {
      // fall through
    }
  }
  return safeValue(() => localStorage.getItem(key), null);
}

export async function storageSet(key: string, value: string): Promise<void> {
  safe(() => localStorage.setItem(key, value));
  if (isInTelegram()) {
    try {
      await cloudStorage.setItem(key, value);
    } catch {
      // Device copy is enough.
    }
  }
}

/** Everything kept under keys that start with these letters, on Telegram's side or this device. */
export async function storageAll(prefix: string): Promise<Record<string, string>> {
  const found: Record<string, string> = {};
  safe(() => {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)!;
      if (key.startsWith(prefix)) found[key] = localStorage.getItem(key) ?? "";
    }
  });
  if (isInTelegram()) {
    try {
      const keys = (await cloudStorage.getKeys()).filter((k) => k.startsWith(prefix));
      // Telegram's copy follows the person to their other devices, so it wins.
      if (keys.length)
        for (const [k, v] of Object.entries(await cloudStorage.getItems(keys))) if (v) found[k] = v;
    } catch {
      // The copy on this device is enough.
    }
  }
  return found;
}

/** Whether this Telegram can send a card the bot prepared (Mini Apps 8.0 and later). */
export function canShareMessage(): boolean {
  return isInTelegram() && safeValue(() => shareMessage.isAvailable(), false);
}

/**
 * Opens Telegram's share box for a card the bot prepared. "done" when it was sent or the person
 * closed the box; "failed" when the box couldn't show the card (the caller sends the plain link).
 */
export async function shareMessageBox(id: string): Promise<"done" | "failed"> {
  if (!canShareMessage()) return "failed";
  try {
    await shareMessage(id);
    return "done";
  } catch (err) {
    return /USER_DECLINED/.test(String(err instanceof Error ? err.message : err)) ? "done" : "failed";
  }
}

export function openTelegram(url: string) {
  if (isInTelegram()) {
    try {
      openTelegramLink(url);
      return;
    } catch {
      // fall through
    }
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

export function openExternal(url: string) {
  if (isInTelegram()) {
    try {
      openLink(url);
      return;
    } catch {
      // fall through
    }
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

function safe(fn: () => void) {
  try {
    fn();
  } catch {
    // Feature unsupported on this client: ignore.
  }
}

function safeValue<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

/**
 * Where the phone is now, for the shop's map pin. Telegram's own location first (it asks once
 * and remembers); a regular browser's location otherwise. Null if refused or not available.
 */
export async function currentLocation(): Promise<{ lat: number; lng: number } | null> {
  if (isInTelegram()) {
    try {
      if (locationManager.isSupported()) {
        if (!locationManager.isMounted()) await locationManager.mount();
        const loc = await locationManager.requestLocation();
        if (loc) return { lat: loc.latitude, lng: loc.longitude };
        return null;
      }
    } catch {
      // fall through to the browser
    }
  }
  if (!("geolocation" in navigator)) return null;
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 15_000 },
    ),
  );
}

import { api } from "./api";
import { canShareMessage, openTelegram, shareMessageBox } from "./telegram";

/** What a share card shows: Yene Store, a shop, or one item (the server only makes cards for open shops). */
export type ShareTarget =
  | { kind: "market" }
  | { kind: "shop"; code: string }
  | { kind: "product"; code: string; productId: string }
  | { kind: "group"; id: string }
  | { kind: "auction"; id: string }
  /** An item with this person's own link in it ("Share and earn"). */
  | { kind: "earn"; code: string; productId: string }
  | { kind: "thing"; thingId: string };

/** Telegram's own "share to a chat" page for a link, with a line of words above it. */
export function shareUrl(link: string, text: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
}

/** Opens Telegram's chat picker to send a shop or item link. */
export function share(link: string, text: string) {
  openTelegram(shareUrl(link, text));
}

/**
 * Shares a card with the picture, name and an Open button (Telegram's prepared message). If this
 * Telegram can't, or the card can't be made, the plain link goes instead, so sharing always works.
 */
let sharing = 0;
let runs = 0;
/** A Telegram that never says the share box closed must not leave Share dead until a reload. */
export const SHARE_RELEASE_MS = 30_000;

export async function shareCard(target: ShareTarget, link: string, text: string) {
  // Making the card can take a few seconds: a second tap meanwhile would open a second share box.
  if (sharing) return;
  const run = ++runs;
  sharing = run;
  // A late finish of a released run must not clear the guard of a newer one.
  const release = setTimeout(() => {
    if (sharing === run) sharing = 0;
  }, SHARE_RELEASE_MS);
  try {
    if (canShareMessage()) {
      try {
        const { id } =
          target.kind === "earn"
            ? await api<{ id: string }>(`/shops/${target.code}/products/${target.productId}/earn/card`, {
                method: "POST",
              })
            : await api<{ id: string }>("/share", { body: target });
        if ((await shareMessageBox(id)) === "done") return;
      } catch {
        // The plain link below.
      }
    }
    if (sharing !== run) return;
    share(link, text);
  } finally {
    clearTimeout(release);
    if (sharing === run) sharing = 0;
  }
}

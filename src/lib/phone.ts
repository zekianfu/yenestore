import { api, ApiError, type Me } from "./api";
import { t } from "./i18n";
import { askForPhone } from "./telegram";

/**
 * "Share my phone" in one place for the cart, sign-up and requests. Resolves with the updated
 * person once the server has the number, or with words to show when it didn't arrive. Turning it
 * down in Telegram (or opening outside Telegram) is the person's choice and shows nothing.
 */
export async function sharePhone(
  me: Me,
  wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
): Promise<{ me: Me } | { error: string } | null> {
  const result = await askForPhone();
  if (result === "denied" || result === "unavailable") return null;
  if (typeof result === "object") {
    try {
      const ok = await api<{ phone: string }>("/me/phone", { body: { response: result.raw } });
      return { me: { ...me, phone: ok.phone } };
    } catch (err) {
      // A refusal the server explains (for example a number already used) is shown as it is;
      // anything else falls through to waiting for the bot's copy of the number.
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) return { error: err.message };
    }
  }
  // The number also reaches the bot as a contact message: wait for the server to have it.
  for (let i = 0; i < 12; i++) {
    await wait(1500);
    const fresh = await api<Me>("/me").catch(() => null);
    if (fresh?.phone) return { me: fresh };
  }
  return { error: t().phoneNotArrived };
}

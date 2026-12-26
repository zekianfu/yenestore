/**
 * "Copy number and open Telebirr" on the pay pages. Telebirr publishes no link that opens its app
 * at a payment, so the number is copied and Telebirr's own store page opens: it shows "Open"
 * when Telebirr is installed (one more tap), or lets the person install it.
 * Store ids checked 26 Dec 2026: App Store id1553601084, Google Play cn.tydic.ethiopay.
 */
export const TELEBIRR_IOS = "https://apps.apple.com/app/id1553601084";
export const TELEBIRR_ANDROID = "https://play.google.com/store/apps/details?id=cn.tydic.ethiopay";

/** Telebirr's store page for this phone, or null on a computer (there is no Telebirr there). */
export function telebirrStoreLink(userAgent: string): string | null {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return TELEBIRR_IOS;
  if (/Android/i.test(userAgent)) return TELEBIRR_ANDROID;
  return null;
}

/** Copies words to the clipboard; the older way when the clipboard API is refused. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      area.setSelectionRange(0, text.length); // iPhone selects nothing with select() alone
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

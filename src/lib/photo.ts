import { api, ApiError, timeoutSignal, type Upload } from "./api";
import { t } from "./i18n";

/**
 * Product photos and logos: shrunk on the phone, then sent straight to storage with a one-time upload
 * address from the API (the photo never passes through our server).
 */
const MAX_SIDE = 1600;
const QUALITY = 0.82;
const LOGO_SIDE = 512;

const unreadable = () => new ApiError(0, "bad_photo", t().errPhotoUnreadable);

/** Encodes the canvas as WebP, or JPEG where WebP can't be made. */
async function encode(canvas: HTMLCanvasElement): Promise<Blob> {
  const make = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, QUALITY));
  // Older iPhones can't make WebP and silently return PNG instead: use JPEG there.
  const webp = await make("image/webp");
  if (webp && webp.type === "image/webp") return webp;
  const jpeg = await make("image/jpeg");
  if (!jpeg) throw unreadable();
  return jpeg;
}

/** Draws the photo at most 1600 px on its long side. */
export async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw unreadable();
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return encode(canvas);
}

/** A logo (plan section 5): the middle square of the picture, 512 × 512 px, on white. */
export async function squareLogo(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw unreadable();
  const side = Math.min(bitmap.width, bitmap.height);
  const out = Math.min(LOGO_SIDE, side);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = out;
  const ctx = canvas.getContext("2d")!;
  // Transparent logos sit on white, as they will on the shop page.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, out, out);
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, out, out);
  bitmap.close();
  return encode(canvas);
}

/** Shrinks and uploads one product photo; returns its storage key and an address to show it. */
export async function uploadPhoto(code: string, file: File): Promise<{ key: string; preview: string }> {
  return send(code, "product", await shrink(file));
}

/** Crops and uploads a logo; it is used only once the Look is published. */
export async function uploadLogo(code: string, file: File): Promise<{ key: string; preview: string }> {
  return send(code, "logo", await squareLogo(file));
}

/** Shrinks and uploads the photo for a post to followers. */
export async function uploadPostPhoto(code: string, file: File): Promise<{ key: string; preview: string }> {
  return send(code, "post", await shrink(file));
}

/** Shrinks and uploads a photo for the shop's own front page. */
export async function uploadPagePhoto(code: string, file: File): Promise<{ key: string; preview: string }> {
  return send(code, "page", await shrink(file));
}

async function send(code: string, kind: "product" | "logo" | "post" | "page", blob: Blob) {
  return sendPublic(
    await api<Upload>(`/manage/${code}/uploads`, { body: { kind, contentType: blob.type } }),
    blob,
  );
}

/**
 * An application paper (licence, ID or shop photo) into the PRIVATE bucket. The preview is made
 * on the phone from the file itself: the paper is never read back from storage.
 */
export async function uploadPaper(kind: "licence" | "id" | "shop" | "receipt", file: File) {
  const blob = await shrink(file);
  return sendPrivate(await api<Upload>("/apply/uploads", { body: { kind, contentType: blob.type } }), blob);
}

/** A photo of an expense's paper receipt, into the private bucket. */
export async function uploadEntryReceipt(code: string, file: File) {
  const blob = await shrink(file);
  return sendPrivate(
    await api<Upload>(`/manage/${code}/entries/upload`, { body: { contentType: blob.type } }),
    blob,
  );
}

/** A payment receipt (paywall), into the PRIVATE bucket; only the owner sends one. */
export async function uploadReceipt(code: string, file: File) {
  const blob = await shrink(file);
  return sendPrivate(
    await api<Upload>(`/manage/${code}/billing/uploads`, { body: { contentType: blob.type } }),
    blob,
  );
}

/** The receipt of a top place on a Deals day, or of someone paid for sharing: private. */
export async function uploadDealReceipt(code: string, file: File) {
  const blob = await shrink(file);
  return sendPrivate(
    await api<Upload>(`/manage/${code}/receipt-uploads`, { body: { contentType: blob.type } }),
    blob,
  );
}

/** An ad's banner picture (ads.png, A3): public once the ad runs, like product photos. */
export async function uploadAdPicture(code: string, file: File) {
  const blob = await shrink(file);
  return sendPublic(
    await api<Upload>(`/manage/${code}/ads/uploads`, { body: { kind: "picture", contentType: blob.type } }),
    blob,
  );
}

/** The receipt for an ad's payment, into the PRIVATE bucket like a plan receipt. */
export async function uploadAdReceipt(code: string, file: File) {
  const blob = await shrink(file);
  return sendPrivate(
    await api<Upload>(`/manage/${code}/ads/uploads`, { body: { kind: "receipt", contentType: blob.type } }),
    blob,
  );
}

/** A Yene Store (or another company's) banner picture: super admin only. */
export async function uploadHouseBanner(file: File) {
  const blob = await shrink(file);
  return sendPublic(await api<Upload>("/admin/ads/uploads", { body: { contentType: blob.type } }), blob);
}

/** Shrinks a photo and sends it where the given address of ours says (lib/sell.ts, reviews, problems). */
export async function uploadTo(path: string, file: File, body: Record<string, unknown> = {}) {
  const blob = await shrink(file);
  return sendTo(await api<Upload>(path, { body: { ...body, contentType: blob.type } }), blob);
}

/** How long one photo may take to reach storage before it counts as failed (slow mobile data). */
const UPLOAD_MS = 90_000;

/** Sends the shrunk photo to storage with the signed form; public and private buckets alike. */
async function sendTo(up: Upload, blob: Blob) {
  const form = new FormData();
  for (const [k, v] of Object.entries(up.fields)) form.append(k, v);
  form.append("file", blob);
  let res: Response;
  try {
    res = await fetch(up.url, { method: "POST", body: form, signal: timeoutSignal(UPLOAD_MS) });
  } catch (err) {
    // Older phones end a timed-out request as AbortError; nothing else here aborts an upload.
    const slow = err instanceof DOMException && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new ApiError(0, "network", slow ? t().errUploadSlow : t().errUploadOffline);
  }
  if (!res.ok) throw new ApiError(res.status, "upload_failed", t().errUploadFailed);
  return { key: up.key, preview: URL.createObjectURL(blob) };
}

const sendPublic = sendTo;
const sendPrivate = sendTo;

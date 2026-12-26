import { api } from "./api";

/** Ads (design-renders-2026-12-25/ads.png, adtimes.png): helpers shared by the marketplace and ad pages. */

/** Counts a tap on an ad for the owner's numbers; never in the buyer's way. */
export function tapAd(adId: number | null | undefined) {
  if (adId) void api(`/ads/${adId}/tap`, { method: "POST", body: {} }).catch(() => {});
}

export * from "./ad-time";

import { useState } from "react";
import { api } from "../lib/api";
import { t } from "../lib/i18n";
import { ts } from "../lib/i18n-sell";
import { useLoad } from "../lib/load";
import type { ItemTalk } from "../lib/sell";
import { ReviewItem } from "./MarketViews";
import { PhotoStrip } from "./PhotoParts";
import { Failed, Loading, PageTitle } from "./common";

/**
 * An item's own reviews (4-buy.png): from delivered orders that had it, with the buyers' photos.
 */

/** "★ 4.9 · 23 reviews" under the price; nothing before the first review. */
export function ItemStars({ talk }: { talk: ItemTalk | null }) {
  if (!talk?.count || talk.average === null) return null;
  return (
    <p className="ir-stars">
      <i>★</i> {talk.average.toFixed(1)} · {t().reviewsCount(talk.count)}
    </p>
  );
}

/** On the item's page: the newest photos and the first three reviews, the rest behind "All 23". */
export function ItemReviewsPart({
  talk,
  shopName,
  onAll,
}: {
  talk: ItemTalk;
  shopName: string;
  onAll: () => void;
}) {
  const s = ts();
  if (!talk.reviews.length) return null;
  const photos = talk.reviews.flatMap((r) => r.photos).slice(0, 12);
  return (
    <>
      <div className="sh">
        <b>{s.reviews}</b>
        {talk.count > 3 && <button onClick={onAll}>{s.allN(talk.count)}</button>}
      </div>
      <PhotoStrip srcs={photos} />
      <div className="g">
        {talk.reviews.slice(0, 3).map((r) => (
          <ReviewItem key={r.id} r={{ ...r, photos: [] }} shopName={shopName} />
        ))}
      </div>
    </>
  );
}

export function ItemReviewsView({ code, id, shopName }: { code: string; id: string; shopName: string }) {
  const s = ts();
  const w = t();
  const path = `/shops/${code}/products/${id}/talk`;
  const load = useLoad(() => api<ItemTalk>(path), [path]);
  const [more, setMore] = useState<{ rows: ItemTalk["reviews"]; next: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  if (load.error && !load.data) return <Failed text={load.error} retry={load.reload} />;
  const d = load.data;
  if (!d) return <Loading />;
  const next = more ? more.next : d.nextAfter;
  const loadMore = async () => {
    setBusy(true);
    try {
      const p = await api<ItemTalk>(`${path}?after=${next}`);
      setMore({ rows: [...(more?.rows ?? []), ...p.reviews], next: p.nextAfter });
    } catch {
      // The button stays.
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="app">
      <PageTitle text={s.reviews} />
      <ItemStars talk={d} />
      {d.reviews.length === 0 ? (
        <p className="empty">{w.noReviewsYet}</p>
      ) : (
        <div className="g">
          {[...d.reviews, ...(more?.rows ?? [])].map((r) => (
            <ReviewItem key={r.id} r={r} shopName={shopName} />
          ))}
        </div>
      )}
      {next !== null && (
        <div style={{ padding: "0 16px 18px" }}>
          <button className="pill grey" disabled={busy} onClick={() => void loadMore()}>
            {busy ? w.loading : w.showMore}
          </button>
        </div>
      )}
    </div>
  );
}

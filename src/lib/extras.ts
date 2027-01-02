import { api } from "./api";
import type { ItemExtras } from "./auctions";
import { clockGap } from "./clock";
import { useLoad } from "./load";

/** What an item page shows besides its own price: buying together, and an auction running on it. */
export const useExtras = (code: string, id: string) =>
  useLoad(
    () =>
      api<ItemExtras>(`/shops/${code}/products/${id}/together`).then(
        (d) => ({ ...d, gap: d.together ? clockGap(d.together.now) : 0 }),
        // An item page never fails because of this part.
        () => null,
      ),
    [code, id],
  );
export type Extras = ReturnType<typeof useExtras>["data"];

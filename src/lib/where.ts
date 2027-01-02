import { useState } from "react";
import { api, type Me, type ShopPage } from "./api";
import { useLoad, useOffFeatures } from "./load";
import { sharePhone } from "./phone";
import { haptic } from "./telegram";

export interface Place {
  fulfilment: "delivery" | "pickup";
  zoneId: number | null;
  address: string | null;
  note: string | null;
}

/**
 * Where an order goes, as on the cart page: delivery or pickup, area, address, phone and a note.
 * Used where one item is ordered outside the cart (an auction that was won, buying together).
 */
export function useWhere(code: string, me: Me, setMe: (m: Me) => void, itemsSantim: number) {
  const page = useLoad(() => api<ShopPage>(`/shops/${code}`), [code]);
  const deliveryOff = useOffFeatures().has("delivery");
  const [picked, setPicked] = useState<"delivery" | "pickup">("delivery");
  const [pickedZone, setZone] = useState<number | "" | null>(null);
  const [address, setAddress] = useState(me.savedAddress ?? "");
  const [note, setNote] = useState("");
  const [phoneWait, setPhoneWait] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const d = page.data;
  const shop = d?.shop;
  const fulfilment = shop && (!shop.deliveryEnabled || deliveryOff) ? "pickup" : picked;
  const wanted = pickedZone ?? d?.myZoneId ?? "";
  const zone = d?.zones.find((z) => z.id === wanted);
  const free =
    shop != null && shop.freeDeliveryAboveSantim !== null && itemsSantim >= shop.freeDeliveryAboveSantim;
  return {
    page: d,
    error: page.error,
    reload: page.reload,
    fee: fulfilment === "delivery" && !free ? (zone?.feeSantim ?? 0) : 0,
    ready:
      Boolean(me.phone) &&
      shop?.status === "open" &&
      (fulfilment === "pickup" || (zone !== undefined && address.trim().length >= 3)),
    place: {
      fulfilment,
      zoneId: fulfilment === "delivery" ? (zone?.id ?? null) : null,
      address: fulfilment === "delivery" ? address.trim() : null,
      note: note.trim() || null,
    } satisfies Place,
    phoneError,
    form: {
      deliveryOff,
      fulfilment,
      setPicked,
      zoneId: zone?.id ?? "",
      setZone,
      free,
      address,
      setAddress,
      note,
      setNote,
      phone: me.phone,
      phoneWait,
      askPhone: async () => {
        haptic();
        setPhoneWait(true);
        setPhoneError(null);
        try {
          const r = await sharePhone(me);
          if (r && "me" in r) setMe(r.me);
          else if (r) setPhoneError(r.error);
        } finally {
          setPhoneWait(false);
        }
      },
    },
  };
}

export type Where = ReturnType<typeof useWhere>;

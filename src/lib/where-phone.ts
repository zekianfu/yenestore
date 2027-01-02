import { useState } from "react";
import type { Me } from "./api";
import { sharePhone } from "./phone";

/** Only the phone part of `useWhere`, without reading the shop. */
export function useWherePhone(me: Me, setMe: (m: Me) => void) {
  const [phoneWait, setWait] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return {
    phone: me.phone,
    phoneWait,
    error,
    askPhone: async () => {
      setWait(true);
      setError(null);
      try {
        const r = await sharePhone(me);
        if (r && "me" in r) setMe(r.me);
        else if (r) setError(r.error);
      } finally {
        setWait(false);
      }
    },
  };
}

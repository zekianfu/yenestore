import { useState } from "react";
import { api, offFeatures, type FollowState } from "./api";
import { useLoad } from "./load";

/** The shop page's follow state, kept by the page so the button and the follower count agree. */
export interface FollowHandle {
  code: string;
  state: FollowState | null;
  on: boolean;
  set: (s: FollowState) => void;
  /** A failed Follow tap, shown by the shop page under its header. */
  error: string | null;
  setError: (e: string | null) => void;
}

/** The shop's follow state and whether following is switched on. Failing to load hides the button. */
export function useFollow(code: string): FollowHandle {
  const load = useLoad(async () => {
    const [state, off] = await Promise.all([api<FollowState>(`/shops/${code}/follow`), offFeatures()]);
    return { state, on: !off.has("follows") };
  }, [code]);
  const [error, setError] = useState<string | null>(null);
  return {
    code,
    state: load.data?.state ?? null,
    on: load.data?.on ?? false,
    set: (state) => load.setData((d) => (d ? { ...d, state } : d)),
    error,
    setError,
  };
}

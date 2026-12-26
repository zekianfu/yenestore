import { useEffect, useState } from "react";
import { offFeatures } from "./api";

/**
 * Whether seals show (the "verified" switch is on). One shared answer for a minute, so a list of
 * fifty shops asks the server once, not fifty times. The server already sends `verified` only
 * while the switch is on; this is the second check, so until the first answer: shown.
 */
let known: { at: number; on: boolean } | null = null;
let asking: Promise<boolean> | null = null;

function ask(): Promise<boolean> {
  if (known && Date.now() - known.at < 60_000) return Promise.resolve(known.on);
  asking ??= offFeatures()
    .then((off) => {
      known = { at: Date.now(), on: !off.has("verified") };
      return known.on;
    })
    .finally(() => {
      asking = null;
    });
  return asking;
}

export function useSealsOn(): boolean {
  const [on, setOn] = useState<boolean>(known?.on ?? true);
  useEffect(() => {
    let live = true;
    void ask().then((v) => live && setOn(v));
    return () => {
      live = false;
    };
  }, []);
  return on;
}

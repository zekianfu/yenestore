import { useRef } from "react";

/**
 * The key a form is saved with. Saving the same words again after a lost answer sends the same
 * key, and the server writes them once; changed words are another save. `done` after a save that
 * worked: the same amount typed later is a new one.
 */
export function useFormKey() {
  const last = useRef<{ words: string; key: string } | null>(null);
  return {
    with: <T extends object>(body: T): T & { clientKey: string } => {
      const words = JSON.stringify(body);
      if (last.current?.words !== words) last.current = { words, key: crypto.randomUUID() };
      return { ...body, clientKey: last.current.key };
    },
    done: () => {
      last.current = null;
    },
  };
}

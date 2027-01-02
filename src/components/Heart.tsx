import { useState } from "react";
import { setSaved, useSaved } from "../lib/saved";
import { tb } from "../lib/i18n-buy";
import { errorText } from "../lib/load";
import { haptic, hapticNotify } from "../lib/telegram";

export function HeartShape({ on, size = 20 }: { on: boolean; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={on ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 20.3C6.4 16.2 3.3 13 3.3 9.3a4.6 4.6 0 0 1 8.7-2.1 4.6 4.6 0 0 1 8.7 2.1c0 3.7-3.1 6.9-8.7 11Z" />
    </svg>
  );
}

/** Saves an item, or takes it off the saved ones. Draws nothing while saving is switched off. */
export function Heart({
  code,
  id,
  className,
  onFail,
  onChange,
}: {
  code: string;
  id: string;
  className: string;
  onFail: (text: string) => void;
  onChange?: (on: boolean) => void;
}) {
  const on = useSaved(code, id);
  const [busy, setBusy] = useState(false);
  if (on === null) return null;
  const tap = async () => {
    haptic();
    setBusy(true);
    try {
      await setSaved(code, id, !on);
      onChange?.(!on);
    } catch (err) {
      hapticNotify("error");
      onFail(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      className={`${className}${on ? " on" : ""}`}
      aria-label={on ? tb().unsave : tb().save}
      aria-pressed={on}
      disabled={busy}
      onClick={() => void tap()}
    >
      <HeartShape on={on} />
    </button>
  );
}

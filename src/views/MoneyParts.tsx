import { useId, type ReactNode } from "react";
import { Icon } from "../components/Icon";
import { amount } from "../lib/money";
import { haptic } from "../lib/telegram";
import { Chev } from "./common";

/** One row of a grouped list: a coloured picture, a name with a small second line, a value. */
export function Row({
  icon,
  colour,
  left,
  label,
  sub,
  value,
  tone,
  strong,
  onClick,
}: {
  icon?: string;
  colour?: string;
  /** Something else in place of the icon (a photo, initials). */
  left?: ReactNode;
  label: string;
  sub?: string | null;
  value?: ReactNode;
  tone?: "in" | "bad";
  strong?: boolean;
  onClick?: () => void;
}) {
  const inside = (
    <>
      {icon && (
        <div className="tile" style={{ background: colour }}>
          <Icon name={icon} size={18} />
        </div>
      )}
      {left}
      <span>
        {label}
        {sub && <small className="sub">{sub}</small>}
      </span>
      {value !== undefined && <em className={tone}>{value}</em>}
      {onClick && <Chev />}
    </>
  );
  const cls = `it${sub ? " tall" : ""}${strong ? " sum" : ""}`;
  return onClick ? (
    <button className={cls} onClick={onClick}>
      {inside}
    </button>
  ) : (
    <div className={cls}>{inside}</div>
  );
}

/** The one big number a page is about. */
export function BigNumber({
  label,
  santim,
  sub,
  children,
}: {
  label: string;
  santim: number;
  sub?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="bigcard">
      <div className="k">{label}</div>
      <div className="big">
        {amount(santim)} <small>ETB</small>
      </div>
      {sub && <div className="s">{sub}</div>}
      {children}
    </div>
  );
}

/** Typing one amount, large and in the middle. */
export function AmountBox({
  label,
  value,
  onChange,
  disabled,
  focus,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  focus?: boolean;
}) {
  const id = useId();
  return (
    <label className="amt" htmlFor={id}>
      <span className="vh">{label}</span>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        placeholder="0"
        value={value}
        disabled={disabled}
        // The page is about this number, so the keypad opens with it.
        autoFocus={focus}
        size={Math.max(1, value.length)}
        maxLength={13}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ""))}
      />
      <small>ETB</small>
    </label>
  );
}

/** One choice out of a few, as pills that wrap. */
export function Choices<T extends string>({
  options,
  value,
  onPick,
}: {
  options: Array<{ id: T; label: string }>;
  value: T | null;
  onPick: (id: T) => void;
}) {
  return (
    <div className="wchips">
      {options.map((o) => (
        <button
          key={o.id}
          className={o.id === value ? "s" : ""}
          aria-pressed={o.id === value}
          onClick={() => {
            haptic("light");
            onPick(o.id);
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A segmented control: one of two to four, in one line. */
export function Seg<T extends string>({
  options,
  value,
  onPick,
}: {
  options: Array<{ id: T; label: string }>;
  value: T;
  onPick: (id: T) => void;
}) {
  return (
    <div className="seg sm">
      {options.map((o) => (
        <button
          key={o.id}
          className={o.id === value ? "s" : ""}
          aria-pressed={o.id === value}
          onClick={() => onPick(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A question over the page before something is taken back. */
export function Ask({
  text,
  yes,
  no,
  busy,
  also,
  onYes,
  onNo,
}: {
  text: string;
  yes: string;
  no: string;
  busy: boolean;
  also?: { label: string; onClick: () => void };
  onYes: () => void;
  onNo: () => void;
}) {
  return (
    <div className="sheet-bg" onClick={onNo}>
      <div className="sheet leave-sheet" role="dialog" aria-label={text} onClick={(e) => e.stopPropagation()}>
        <h2>{text}</h2>
        <div className="leave-acts">
          <button className="pill grey red-text" disabled={busy} onClick={onYes}>
            {yes}
          </button>
          {also && (
            <button className="pill grey red-text" disabled={busy} onClick={also.onClick}>
              {also.label}
            </button>
          )}
          <button className="pill blue" disabled={busy} onClick={onNo}>
            {no}
          </button>
        </div>
      </div>
    </div>
  );
}

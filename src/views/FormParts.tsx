import { useId, type ReactNode } from "react";
import { Icon } from "../components/Icon";
import { t } from "../lib/i18n";

/*
 * Form pieces shared by sign-up, setup, products and paying (owner, 27 Dec: people didn't see where
 * to type): each question in its own card, its name small above the typing line (styles: .fq*).
 */

/** One question: its name above, "Optional" when it is, the box to fill, and a short help line. */
export function Field({
  label,
  optional,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  optional?: boolean;
  hint?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  const w = t();
  const labelId = useId();
  // A question with one box names that box; one with several choices names the group.
  const group = htmlFor ? {} : { role: "group", "aria-labelledby": labelId };
  return (
    <div className="fq" {...group}>
      {/* Style 1 (inputs.png, 27 Dec): the name small inside the card, the typing line under it. */}
      <div className="fq-card">
        <label className="fq-l" id={labelId} htmlFor={htmlFor}>
          <span>{label}</span>
          {optional && <small>{w.optional}</small>}
        </label>
        {children}
      </div>
      {hint && <p className="fq-h">{hint}</p>}
    </div>
  );
}

/** A large place to tap for a photo: the photo once chosen, "Added" after a reload. */
export function PhotoBox({
  id,
  preview,
  added,
  busy,
  disabled,
  onPick,
}: {
  /** Pass the same id as the question's htmlFor, so its name is read with the button. */
  id?: string;
  preview?: string;
  added: boolean;
  busy: boolean;
  disabled: boolean;
  onPick: () => void;
}) {
  const w = t();
  return (
    <button id={id} className={`fq-up${added ? " on" : ""}`} disabled={disabled} onClick={onPick}>
      {preview ? <img src={preview} alt="" /> : <Icon name={added ? "check" : "camera"} size={22} />}
      <span>{busy ? w.uploading : added ? w.changePhoto : w.tapToAddPhoto}</span>
      {added && !busy && <small className="good">{w.addedPaper}</small>}
    </button>
  );
}

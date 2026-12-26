import { YeneMark } from "../components/YeneMark";
import { Icon } from "../components/Icon";
import type { Language } from "../lib/api";
import { LANGUAGES } from "../lib/i18n";

/** Asked on first open: Telegram has no Amharic or Afaan Oromoo interface to tell us (plan section 7). */
export function LanguageView({ onPick }: { onPick: (l: Language) => void }) {
  return (
    <div className="app lang">
      <div className="done">
        <div className="brand-xl">
          <YeneMark size={64} label="Yene Store" />
        </div>
        <h1>ቋንቋ ይምረጡ</h1>
        <p>Choose your language</p>
      </div>
      <div className="g nt">
        {LANGUAGES.map((l) => (
          <button key={l.id} className="it" onClick={() => onPick(l.id)}>
            <span>{l.name}</span>
            <em>{l.note}</em>
            <span className="chev" style={{ flex: "none" }}>
              <Icon name="chev" size={16} />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

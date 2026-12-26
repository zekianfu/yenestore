import { useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { api, ApiError } from "../lib/api";
import { language, t } from "../lib/i18n";
import { type KindField, loadKinds, type PriceUnit } from "../lib/kinds";
import { useLeaveGuard } from "../lib/leave-guard";
import { useLoad } from "../lib/load";
import { haptic, hapticNotify } from "../lib/telegram";
import { Toggle } from "./BillingViews";
import { Chev, Failed, Fab, Loading, Notice, PageTitle } from "./common";

/**
 * Super admin: shop kinds (kinds.png K6 list, K7 editor). A kind is what a shop sells and how
 * buyers act on it: order with a cart, or ask the seller (cars, rentals, houses). Only a super
 * admin opens these pages; the server checks the role on every request.
 */

interface AdminField extends KindField {
  hidden?: boolean;
}
interface AdminKind {
  key: string;
  nameEn: string;
  nameAm: string;
  noteEn: string;
  noteAm: string;
  icon: string;
  colour: string;
  mode: "order" | "ask";
  units: PriceUnit[];
  dates: "none" | "range" | "day";
  fields: AdminField[];
  options: string[];
  builtIn: boolean;
  signup: boolean;
  shops: number;
}
interface KindList {
  kinds: AdminKind[];
  icons: string[];
}

const COLOURS = [
  "#2A78C0",
  "#32ADE6",
  "#5856D6",
  "#AF52DE",
  "#FF2D55",
  "#FF3B30",
  "#FF9500",
  "#FFCC00",
  "#34C759",
  "#00C7BE",
  "#A5482E",
  "#8E8E93",
];
const errorText = (err: unknown) =>
  err instanceof ApiError || err instanceof Error ? err.message : String(err);

function kindLine(k: AdminKind, w: ReturnType<typeof t>): string {
  const shown = k.fields.filter((f) => !f.hidden).length;
  const parts = [k.mode === "ask" ? w.modeAsk : w.modeOrder, w.kindFields(shown)];
  if (k.units.includes("day")) parts.push(w.kindPerDay);
  if (k.units.includes("month")) parts.push(w.kindPerMonth);
  if (k.dates === "range") parts.push(w.kindDates);
  if (k.dates === "day") parts.push(w.kindVisit);
  parts.push(w.kindShops(k.shops));
  return parts.join(" · ");
}

export function AdminKindsView({ nav }: { nav: Nav }) {
  const w = t();
  const list = useLoad(() => api<KindList>("/admin/kinds"), []);
  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;
  if (!list.data) return <Loading />;
  return (
    <div className="app wide">
      <PageTitle text={w.shopKinds} />
      <div className="g">
        {list.data.kinds.map((k) => (
          <button
            className="it tall"
            key={k.key}
            onClick={() => {
              haptic();
              nav.go({ name: "adminKind", key: k.key });
            }}
          >
            <div className="tile" style={{ background: k.colour }}>
              <Icon name={k.icon} size={18} />
            </div>
            <span>
              {language() === "am" ? k.nameAm : k.nameEn}
              <small className="sub">{kindLine(k, w)}</small>
              {!k.signup && <small className="sub">{w.kindHiddenSignup}</small>}
            </span>
            <Chev />
          </button>
        ))}
      </div>
      <Fab label={w.addKind} onClick={() => nav.go({ name: "adminKind" })} />
    </div>
  );
}

interface Draft {
  nameEn: string;
  nameAm: string;
  noteEn: string;
  noteAm: string;
  icon: string;
  colour: string;
  mode: "order" | "ask";
  units: PriceUnit[];
  dates: "none" | "range" | "day";
  fields: Array<{ key?: string; label: string; labelAm: string; choices: string }>;
  options: [string, string];
  signup: boolean;
}

const EMPTY: Draft = {
  nameEn: "",
  nameAm: "",
  noteEn: "",
  noteAm: "",
  icon: "box",
  colour: "#2A78C0",
  mode: "order",
  units: ["item"],
  dates: "none",
  fields: [],
  options: ["", ""],
  signup: true,
};

function draftOf(k: AdminKind): Draft {
  return {
    nameEn: k.nameEn,
    nameAm: k.nameAm,
    noteEn: k.noteEn,
    noteAm: k.noteAm,
    icon: k.icon,
    colour: k.colour.toUpperCase(),
    mode: k.mode,
    units: k.units,
    dates: k.dates,
    fields: k.fields
      .filter((f) => !f.hidden)
      .map((f) => ({
        key: f.key,
        label: f.label,
        labelAm: f.labelAm,
        choices: (f.choices ?? []).join("\n"),
      })),
    options: [k.options[0] ?? "", k.options[1] ?? ""],
    signup: k.signup,
  };
}

function bodyOf(d: Draft) {
  const ask = d.mode === "ask";
  return {
    nameEn: d.nameEn,
    nameAm: d.nameAm,
    noteEn: d.noteEn,
    noteAm: d.noteAm,
    icon: d.icon,
    colour: d.colour,
    mode: d.mode,
    units: ask ? d.units : ["item"],
    dates: ask ? d.dates : "none",
    fields: d.fields.map((f) => ({
      ...(f.key ? { key: f.key } : {}),
      label: f.label,
      labelAm: f.labelAm,
      choices: f.choices
        .split("\n")
        .map((c) => c.trim())
        .filter(Boolean),
    })),
    options: ask ? [] : d.options.map((o) => o.trim()).filter(Boolean),
    signup: d.signup,
  };
}

export function AdminKindView({ nav, kindKey }: { nav: Nav; kindKey?: string }) {
  const list = useLoad(() => api<KindList>("/admin/kinds"), []);
  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;
  if (!list.data) return <Loading />;
  const kind = kindKey ? list.data.kinds.find((k) => k.key === kindKey) : undefined;
  if (kindKey && !kind) return <Failed text={t().notFound} retry={list.reload} />;
  return <KindEditor key={kindKey ?? "new"} nav={nav} kind={kind} icons={list.data.icons} />;
}

function KindEditor({ nav, kind, icons }: { nav: Nav; kind?: AdminKind; icons: string[] }) {
  const w = t();
  const start = kind ? draftOf(kind) : EMPTY;
  const [d, setD] = useState<Draft>(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(d) !== JSON.stringify(start);
  useLeaveGuard(dirty && !busy);

  const ask = d.mode === "ask";
  const modeLocked = Boolean(kind && kind.shops > 0);
  const sent = new Set(d.fields.map((f) => f.key).filter(Boolean));
  const removed = (kind?.fields ?? []).filter((f) => !sent.has(f.key));
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  const setField = (i: number, patch: Partial<Draft["fields"][number]>) =>
    setD((x) => ({ ...x, fields: x.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) }));

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const path = kind ? `/admin/kinds/${kind.key}` : "/admin/kinds";
      await api(path, { method: kind ? "PUT" : "POST", body: bodyOf(d) });
      hapticNotify("success");
      await loadKinds(true);
      nav.back();
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
      setBusy(false);
    }
  }

  function toggleUnit(u: PriceUnit) {
    haptic();
    const has = d.units.includes(u);
    const next = has ? d.units.filter((x) => x !== u) : [...d.units, u];
    set({ units: next.length ? next : d.units });
  }

  return (
    <div className="app wide" style={{ paddingBottom: 130 }}>
      <PageTitle text={kind ? (language() === "am" ? kind.nameAm : kind.nameEn) : w.addKind} />

      <div className="g">
        <label className="it">
          <label>{w.kindNameEn}</label>
          <input value={d.nameEn} maxLength={40} onChange={(e) => set({ nameEn: e.target.value })} />
        </label>
        <label className="it">
          <label>{w.kindNameAm}</label>
          <input
            value={d.nameAm}
            maxLength={40}
            lang="am"
            onChange={(e) => set({ nameAm: e.target.value })}
          />
        </label>
        <label className="it">
          <label>{w.kindNoteEn}</label>
          <input value={d.noteEn} maxLength={80} onChange={(e) => set({ noteEn: e.target.value })} />
        </label>
        <label className="it">
          <label>{w.kindNoteAm}</label>
          <input
            value={d.noteAm}
            maxLength={80}
            lang="am"
            onChange={(e) => set({ noteAm: e.target.value })}
          />
        </label>
      </div>

      <div className="gl">{w.kindPicture}</div>
      <div className="g">
        <div className="swatches">
          {icons.map((ic) => (
            <button
              key={ic}
              className={`kind-ic${d.icon === ic ? " s" : ""}`}
              style={d.icon === ic ? { background: d.colour } : undefined}
              aria-label={ic}
              aria-pressed={d.icon === ic}
              onClick={() => {
                haptic();
                set({ icon: ic });
              }}
            >
              <Icon name={ic} size={20} />
            </button>
          ))}
        </div>
      </div>

      <div className="gl">{w.colour}</div>
      <div className="g">
        <div className="swatches">
          {COLOURS.map((c) => (
            <button
              key={c}
              className={`swatch${d.colour === c ? " s" : ""}`}
              style={{ background: c, outlineColor: d.colour === c ? c : "transparent" }}
              aria-label={c}
              aria-pressed={d.colour === c}
              onClick={() => {
                haptic();
                set({ colour: c });
              }}
            />
          ))}
        </div>
      </div>

      <div className="gl">{w.howBuyersAct}</div>
      <div className="seg">
        {(["order", "ask"] as const).map((m) => (
          <button
            key={m}
            className={d.mode === m ? "s" : ""}
            disabled={modeLocked}
            onClick={() => {
              haptic();
              set({ mode: m, ...(m === "order" ? { units: ["item"], dates: "none" } : {}) });
            }}
          >
            {m === "order" ? w.modeOrder : w.modeAsk}
          </button>
        ))}
      </div>
      {modeLocked && <p className="foot">{w.kindModeLocked}</p>}

      {ask && (
        <>
          <div className="gl">{w.priceIs}</div>
          <div className="g">
            {(["item", "day", "month"] as const).map((u) => (
              <div className="it" key={u}>
                <span>{u === "item" ? w.unitItemOpt : u === "day" ? w.unitDayOpt : w.unitMonthOpt}</span>
                <Toggle
                  on={d.units.includes(u)}
                  label={u}
                  disabled={d.units.length === 1 && d.units.includes(u)}
                  onChange={() => toggleUnit(u)}
                />
              </div>
            ))}
          </div>
          <div className="gl">{w.requestAsks}</div>
          <div className="seg">
            {(["none", "range", "day"] as const).map((x) => (
              <button
                key={x}
                className={d.dates === x ? "s" : ""}
                onClick={() => {
                  haptic();
                  set({ dates: x });
                }}
              >
                {x === "none" ? w.datesNone : x === "range" ? w.datesRange : w.datesDay}
              </button>
            ))}
          </div>
        </>
      )}

      <div className="g" style={{ marginTop: 22 }}>
        <div className="it">
          <span>{w.showForSignups}</span>
          <Toggle on={d.signup} label={w.showForSignups} onChange={(on) => set({ signup: on })} />
        </div>
      </div>

      <div className="gl">{w.productFields}</div>
      {d.fields.map((f, i) => (
        <div className="g" key={f.key ?? `new-${i}`}>
          <label className="it">
            <label>{w.fieldName}</label>
            <input value={f.label} maxLength={30} onChange={(e) => setField(i, { label: e.target.value })} />
          </label>
          <label className="it">
            <label>{w.fieldNameAm}</label>
            <input
              value={f.labelAm}
              maxLength={30}
              lang="am"
              onChange={(e) => setField(i, { labelAm: e.target.value })}
            />
          </label>
          <label className="it">
            <textarea
              value={f.choices}
              rows={2}
              placeholder={w.fieldChoices}
              aria-label={w.fieldChoices}
              onChange={(e) => setField(i, { choices: e.target.value })}
            />
          </label>
          <button
            className="it danger"
            onClick={() => {
              haptic();
              setD((x) => ({ ...x, fields: x.fields.filter((_, j) => j !== i) }));
            }}
          >
            {w.remove}
          </button>
        </div>
      ))}
      <div className="g">
        <button
          className="it link"
          onClick={() => {
            haptic();
            setD((x) => ({ ...x, fields: [...x.fields, { label: "", labelAm: "", choices: "" }] }));
          }}
        >
          <Icon name="plus" size={18} /> {w.addField}
        </button>
      </div>
      {removed.length > 0 && (
        <>
          <div className="gl">{w.removedFields}</div>
          <div className="g">
            {removed.map((f) => (
              <div className="it" key={f.key}>
                <span>{language() === "am" ? f.labelAm : f.label}</span>
                <button
                  className="pill small blue"
                  onClick={() => {
                    haptic();
                    setD((x) => ({
                      ...x,
                      fields: [
                        ...x.fields,
                        {
                          key: f.key,
                          label: f.label,
                          labelAm: f.labelAm,
                          choices: (f.choices ?? []).join("\n"),
                        },
                      ],
                    }));
                  }}
                >
                  {w.bringBack}
                </button>
              </div>
            ))}
          </div>
        </>
      )}
      <p className="foot">{w.removedFieldNote}</p>

      {!ask && (
        <>
          <div className="gl">{w.versionOptions}</div>
          <div className="g">
            {[0, 1].map((i) => (
              <label className="it" key={i}>
                <input
                  value={d.options[i]}
                  maxLength={20}
                  placeholder={i === 0 ? "Size" : "Colour"}
                  onChange={(e) => {
                    const o: [string, string] = [...d.options];
                    o[i] = e.target.value;
                    set({ options: o });
                  }}
                />
              </label>
            ))}
          </div>
          <p className="foot">{modeLocked ? w.kindOptionsLocked : w.versionOptionsHint}</p>
        </>
      )}

      {error && <Notice text={error} error />}
      <div className="bar">
        <button className="pill blue" disabled={busy || !dirty} onClick={() => void save()}>
          {w.save}
        </button>
      </div>
    </div>
  );
}

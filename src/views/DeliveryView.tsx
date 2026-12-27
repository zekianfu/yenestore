import { useState } from "react";
import { Icon } from "../components/Icon";
import { api, ApiError, type DeliverySettings, type Me } from "../lib/api";
import { t } from "../lib/i18n";
import { useLoad } from "../lib/load";
import { haptic, hapticNotify } from "../lib/telegram";
import { fromSantim, toSantim } from "../lib/variants";
import { Failed, Loading, Notice, PageTitle } from "./common";
import { useLeaveGuard } from "../lib/leave-guard";

/** The server's limit for one area's fee: 1,000,000 ETB. */
const MAX_FEE_SANTIM = 100_000_000;

/** A fee may be 0 (free to that area); toSantim refuses 0 because prices can't be free. */
function feeToSantim(text: string): number | null {
  if (/^\s*0+([.,]0*)?\s*$/.test(text)) return 0;
  const v = toSantim(text);
  return v !== null && v <= MAX_FEE_SANTIM ? v : null;
}

interface Row {
  id?: number;
  name: string;
  fee: string;
  active: boolean;
}

/** An on/off switch, as in iPhone Settings. */
export function Switch({
  on,
  label,
  disabled,
  onChange,
}: {
  on: boolean;
  label: string;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      className={`tgl${on ? " on" : ""}`}
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        haptic();
        onChange(!on);
      }}
    >
      <i />
    </button>
  );
}

/** Delivery and pickup (plan section 5): changes are kept on the page until Save. */
export function DeliveryView({
  code,
  me,
  onSaved,
  onContinue,
}: {
  code: string;
  me: Me;
  onSaved: () => void;
  /** Opened from the setup checklist: saving (or keeping what's set) goes on to the next step. */
  onContinue?: () => Promise<void>;
}) {
  const settings = useLoad(() => api<DeliverySettings>(`/manage/${code}/delivery`), [code]);
  const [flash, setFlash] = useState<string | null>(null);
  if (settings.error && !settings.data) return <Failed text={settings.error} retry={settings.reload} />;
  if (!settings.data) return <Loading />;
  const role = me.shops.find((s) => s.code === code)?.role;
  return (
    <DeliveryEditor
      key={settings.data.version}
      code={code}
      settings={settings.data}
      canEdit={role === "owner" || role === "manager"}
      flash={flash}
      reload={() => {
        setFlash(null);
        settings.reload();
      }}
      onContinue={onContinue}
      onSaved={(next) => {
        setFlash(t().deliverySaved);
        settings.setData(next);
        onSaved();
        void onContinue?.();
      }}
    />
  );
}

function DeliveryEditor({
  code,
  settings,
  canEdit,
  flash,
  reload,
  onSaved,
  onContinue,
}: {
  code: string;
  settings: DeliverySettings;
  canEdit: boolean;
  flash: string | null;
  reload: () => void;
  onSaved: (next: DeliverySettings) => void;
  onContinue?: () => Promise<void>;
}) {
  const w = t();
  const [delivery, setDelivery] = useState(settings.deliveryEnabled);
  const [pickup, setPickup] = useState(settings.pickupEnabled);
  const [rows, setRows] = useState<Row[]>(
    settings.zones.map((z) => ({ id: z.id, name: z.name, fee: fromSantim(z.feeSantim), active: z.active })),
  );
  const [freeAbove, setFreeAbove] = useState(
    settings.freeDeliveryAboveSantim === null ? "" : fromSantim(settings.freeDeliveryAboveSantim),
  );
  const [time, setTime] = useState(settings.deliveryTimeText ?? "");
  const [address, setAddress] = useState(settings.pickupAddress ?? "");
  const [hours, setHours] = useState(settings.pickupHours ?? "");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean; reload?: boolean } | null>(
    flash ? { text: flash } : null,
  );

  const setRow = (i: number, patch: Partial<Row>) =>
    setRows((r) => r.map((row, j) => (j === i ? { ...row, ...patch } : row)));

  // What Save would send. New areas with no name, or switched off with no fee, are left out.
  // With delivery off the areas are hidden, so nothing hidden can block Save: new areas are
  // left out and a fee that isn't a number keeps its saved value.
  const saved = new Map(settings.zones.map((z) => [z.id, z.feeSantim]));
  const zones = rows
    .filter((r) =>
      r.id !== undefined ? true : delivery && Boolean(r.name.trim() && (r.active || r.fee.trim())),
    )
    .map((r) => {
      const fee = feeToSantim(r.fee);
      return {
        id: r.id,
        name: r.name,
        feeSantim: fee === null && !delivery && r.id !== undefined ? (saved.get(r.id) ?? null) : fee,
        active: r.active,
      };
    });
  const body = {
    version: settings.version,
    deliveryEnabled: delivery,
    pickupEnabled: pickup,
    pickupAddress: address.trim() || null,
    pickupHours: hours.trim() || null,
    // Hidden while delivery is off: what's typed there then can't block Save.
    freeDeliveryAboveSantim: !delivery
      ? settings.freeDeliveryAboveSantim
      : freeAbove.trim()
        ? toSantim(freeAbove)
        : null,
    deliveryTimeText: time.trim() || null,
    zones,
  };
  const before = {
    ...body,
    deliveryEnabled: settings.deliveryEnabled,
    pickupEnabled: settings.pickupEnabled,
    pickupAddress: settings.pickupAddress,
    pickupHours: settings.pickupHours,
    freeDeliveryAboveSantim: settings.freeDeliveryAboveSantim,
    deliveryTimeText: settings.deliveryTimeText,
    zones: settings.zones.map((z) => ({ id: z.id, name: z.name, feeSantim: z.feeSantim, active: z.active })),
  };
  const changed = JSON.stringify(body) !== JSON.stringify(before);
  useLeaveGuard(canEdit && changed && !busy);

  const save = async () => {
    setNotice(null);
    // Checked here first so the owner sees which line to fix; the server checks it all again.
    const badFee = zones.find((z) => z.feeSantim === null);
    const problem =
      !delivery && !pickup
        ? w.needOneWay
        : badFee
          ? w.feeMissing(badFee.name.trim() || w.newArea)
          : delivery && !zones.some((z) => z.active)
            ? w.needOneArea
            : pickup && address.trim().length < 3
              ? w.needPickupAddress
              : delivery && freeAbove.trim() && body.freeDeliveryAboveSantim === null
                ? w.freeAboveBad
                : null;
    if (problem) {
      window.scrollTo(0, 0);
      return setNotice({ text: problem, error: true });
    }
    setBusy(true);
    haptic("medium");
    try {
      const next = await api<DeliverySettings>(`/manage/${code}/delivery`, { method: "PUT", body });
      hapticNotify("success");
      onSaved(next);
    } catch (err) {
      hapticNotify("error");
      window.scrollTo(0, 0);
      setNotice({
        text: err instanceof Error ? err.message : String(err),
        error: true,
        reload: err instanceof ApiError && err.code === "conflict",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app" style={{ paddingBottom: canEdit ? 140 : 40 }}>
      <PageTitle text={w.deliveryAndPickup} />
      {notice && (
        <>
          <Notice text={notice.text} error={notice.error} />
          {notice.reload && (
            <div style={{ padding: "0 20px 12px" }}>
              <button className="linkb" onClick={reload}>
                {w.tryAgain}
              </button>
            </div>
          )}
        </>
      )}

      <div className="g">
        <div className="it">
          <div className="tile" style={{ background: "#ff9500" }}>
            <Icon name="truck" size={18} />
          </div>
          <span>{w.delivery}</span>
          <Switch on={delivery} label={w.delivery} disabled={!canEdit} onChange={setDelivery} />
        </div>
      </div>

      {delivery && (
        <>
          <div className="gl">{w.areasAndFees}</div>
          <div className="g nt">
            {rows.map((r, i) => (
              <div className="it zone" key={r.id ?? `new-${i}`}>
                {r.id === undefined ? (
                  <input
                    className="zn"
                    value={r.name}
                    placeholder={w.areaName}
                    maxLength={60}
                    disabled={!canEdit}
                    onChange={(e) => setRow(i, { name: e.target.value })}
                  />
                ) : (
                  <span className={r.active ? "" : "muted"}>{r.name}</span>
                )}
                <input
                  className="fee"
                  value={r.fee}
                  inputMode="decimal"
                  placeholder={w.fee}
                  maxLength={10}
                  disabled={!canEdit}
                  aria-label={w.feeFor(r.name || w.newArea)}
                  onChange={(e) => setRow(i, { fee: e.target.value })}
                />
                <em>ETB</em>
                <Switch
                  on={r.active}
                  label={r.name || w.newArea}
                  disabled={!canEdit}
                  onChange={(on) => setRow(i, { active: on })}
                />
              </div>
            ))}
            {canEdit && rows.length === 0 && (
              <button
                className="it"
                onClick={() => setRows(settings.addisAreas.map((name) => ({ name, fee: "", active: false })))}
              >
                <span style={{ color: "var(--a-ink, var(--a))" }}>{w.addAddisAreas}</span>
              </button>
            )}
            {canEdit && rows.length < settings.maxZones && (
              <button
                className="it"
                onClick={() => setRows((r) => [...r, { name: "", fee: "", active: true }])}
              >
                <span style={{ color: "var(--a-ink, var(--a))" }}>{w.addArea}</span>
              </button>
            )}
          </div>
          <p className="gl" style={{ marginTop: -10, marginBottom: 14 }}>
            {w.areasNote}
          </p>

          <div className="gl">{w.deliveryOptions}</div>
          <div className="g nt">
            <label className="it">
              <label>{w.freeDelivery}</label>
              <input
                value={freeAbove}
                inputMode="decimal"
                placeholder={w.freeFromHint}
                maxLength={14}
                disabled={!canEdit}
                onChange={(e) => setFreeAbove(e.target.value)}
              />
              {freeAbove.trim() && <em>ETB</em>}
            </label>
            <label className="it">
              <label>{w.deliveryTime}</label>
              <input
                value={time}
                placeholder={w.deliveryTimeHint}
                maxLength={120}
                disabled={!canEdit}
                onChange={(e) => setTime(e.target.value)}
              />
            </label>
          </div>
        </>
      )}

      <div className="g" style={{ marginTop: delivery ? 0 : 6 }}>
        <div className="it">
          <div className="tile" style={{ background: "var(--a)" }}>
            <Icon name="pin" size={18} />
          </div>
          <span>{w.pickup}</span>
          <Switch on={pickup} label={w.pickup} disabled={!canEdit} onChange={setPickup} />
        </div>
        {pickup && (
          <>
            <label className="it">
              <label>{w.address}</label>
              <input
                value={address}
                placeholder={w.pickupAddressHint}
                maxLength={200}
                disabled={!canEdit}
                onChange={(e) => setAddress(e.target.value)}
              />
            </label>
            <label className="it">
              <label>{w.hours}</label>
              <input
                value={hours}
                placeholder={w.hoursHint}
                maxLength={120}
                disabled={!canEdit}
                onChange={(e) => setHours(e.target.value)}
              />
            </label>
          </>
        )}
      </div>
      {!delivery && !pickup && (
        <p className="gl" style={{ marginTop: -10, color: "var(--red)" }}>
          {w.needOneWay}
        </p>
      )}

      {canEdit && (
        <div className="bar col">
          {onContinue && !changed ? (
            <button className="pill blue" disabled={busy} onClick={() => void onContinue()}>
              {w.continue}
            </button>
          ) : (
            <>
              <p>{changed ? w.unsaved : w.nothingToSave}</p>
              <button className="pill blue" disabled={!changed || busy} onClick={() => void save()}>
                {busy ? w.loading : onContinue ? w.saveContinue : w.save}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

import { Icon } from "../components/Icon";
import { localPhone } from "../lib/admin";
import { t } from "../lib/i18n";
import { etb } from "../lib/money";
import type { Where } from "../lib/where";
import { Chev } from "./common";

/** The phone row alone: for bidding, and for shops that call the buyer. */
export function PhoneRow({ f }: { f: Pick<Where["form"], "phone" | "phoneWait" | "askPhone"> }) {
  const w = t();
  return (
    <div className="it kv">
      <div className="tile" style={{ background: "#34c759" }}>
        <Icon name="phone" size={18} />
      </div>
      {f.phone ? (
        <>
          <span>{localPhone(f.phone)}</span>
          <em>{w.fromTelegram}</em>
        </>
      ) : (
        <>
          <span style={{ color: "var(--grey)", flex: 1 }}>{w.phone}</span>
          <button className="lnk" disabled={f.phoneWait} onClick={() => void f.askPhone()}>
            {f.phoneWait ? w.phoneWaiting : w.sharePhone}
          </button>
        </>
      )}
    </div>
  );
}

export function WherePart({ where }: { where: Where }) {
  const w = t();
  const f = where.form;
  const shop = where.page?.shop;
  if (!shop) return null;
  return (
    <>
      {shop.deliveryEnabled && shop.pickupEnabled && !f.deliveryOff && (
        <div className="seg">
          <button
            className={f.fulfilment === "delivery" ? "s" : ""}
            aria-pressed={f.fulfilment === "delivery"}
            onClick={() => f.setPicked("delivery")}
          >
            {w.delivery}
          </button>
          <button
            className={f.fulfilment === "pickup" ? "s" : ""}
            aria-pressed={f.fulfilment === "pickup"}
            onClick={() => f.setPicked("pickup")}
          >
            {w.pickUpAtShop}
          </button>
        </div>
      )}
      <div className="g">
        {f.fulfilment === "delivery" ? (
          <>
            <label className="it">
              <div className="tile" style={{ background: "#2a78c0" }}>
                <Icon name="pin" size={18} />
              </div>
              <select
                className={`inl${f.zoneId ? " set" : ""}`}
                aria-label={w.area}
                value={f.zoneId}
                onChange={(e) => f.setZone(e.target.value ? Number(e.target.value) : "")}
              >
                <option value="">{w.area}</option>
                {where.page!.zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name} · {f.free || z.feeSantim === 0 ? w.free : etb(z.feeSantim)}
                  </option>
                ))}
              </select>
              <Chev />
            </label>
            <label className="it">
              <div className="tile" style={{ background: "#5ac8fa" }}>
                <Icon name="shop" size={18} />
              </div>
              <input
                className="inl"
                aria-label={w.address}
                value={f.address}
                onChange={(e) => f.setAddress(e.target.value)}
                placeholder={w.addressHint}
                maxLength={300}
              />
            </label>
          </>
        ) : (
          <div className="it tall">
            <div className="tile" style={{ background: "#2a78c0" }}>
              <Icon name="pin" size={18} />
            </div>
            <span>
              {shop.pickupAddress ?? shop.name}
              {shop.pickupHours && <small className="sub">{shop.pickupHours}</small>}
            </span>
          </div>
        )}
        <PhoneRow f={f} />
        <label className="it">
          <div className="tile" style={{ background: "#8e8e93" }}>
            <Icon name="brush" size={18} />
          </div>
          <input
            className="inl"
            aria-label={w.noteShort}
            value={f.note}
            onChange={(e) => f.setNote(e.target.value)}
            placeholder={w.noteShort}
            maxLength={500}
          />
        </label>
      </div>
    </>
  );
}

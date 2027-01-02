import { useEffect, useRef, useState } from "react";
import { Switch } from "./DeliveryView";
import type { Nav } from "../App";
import { Icon, ProductArt } from "../components/Icon";
import { api, ApiError, type BuyerOrder, type CartLine, type Me, type ShopPage } from "../lib/api";
import { sharePhone } from "../lib/phone";
import {
  cartTotal,
  checkoutKey,
  forgetCheckoutKey,
  markCheckoutUncertain,
  settleCheckoutKey,
  type CartItem,
} from "../lib/cart";
import { t } from "../lib/i18n";
import { tp } from "../lib/i18n-page";
import { discountOf, offSays, type DiscountCode } from "../lib/discounts";
import { amount, etb } from "../lib/money";
import { askToMessage, haptic, hapticNotify } from "../lib/telegram";
import { Chev, Failed, Loading, Notice, PageTitle } from "./common";
import { localPhone } from "../lib/admin";
import { useDebounced, useLoad, useOffFeatures } from "../lib/load";
import type { Quote } from "../lib/deals";
import { tds } from "../lib/i18n-deals";
import { AddMoreRows, QtyStepper } from "./WholesaleViews";

/** A code the server said this buyer may use here. */
type Deal = Pick<DiscountCode, "code" | "percent" | "amountSantim" | "minSantim">;

interface Props {
  code: string;
  page: ShopPage | undefined;
  loadShop: (code: string) => Promise<ShopPage>;
  nav: Nav;
  items: CartItem[];
  me: Me;
  setMe: (me: Me) => void;
  onQty: (variantId: number, qty: number) => void;
  onReplace: (items: CartItem[]) => void;
}

/** Cart and checkout on one page (picture 1, screen 4). Cash on delivery only for now. */
export function CartView({ code, page, loadShop, nav, items, me, setMe, onQty, onReplace }: Props) {
  const w = t();
  const off = useOffFeatures();
  const paused = off.has("ordering");
  // Delivery switched off by Yene Store: pickup only, and a delivery-only shop can't take orders.
  const deliveryOff = off.has("delivery");
  const shopData = useLoad(() => (page ? Promise.resolve(page) : loadShop(code)), [code]);
  const data = page ?? shopData.data;
  const shop = data?.shop;

  const [picked, setFulfilment] = useState<"delivery" | "pickup">("delivery");
  // Not chosen yet (null): the area of the buyer's last delivery at this shop, if still offered.
  const [pickedZone, setZoneId] = useState<number | "" | null>(null);
  const wantedZone = pickedZone ?? data?.myZoneId ?? "";
  // An area the shop has since switched off can't stay chosen.
  const zoneId = wantedZone !== "" && data?.zones.some((z) => z.id === wantedZone) ? wantedZone : "";
  // The address remembered at an earlier checkout, in any shop; the buyer can change it.
  const [address, setAddress] = useState(me.savedAddress ?? "");
  const [remember, setRemember] = useState(true);
  const [note, setNote] = useState("");
  // The discount code: what is typed, and the last answer with the items' total it was for.
  const [typedCode, setTypedCode] = useState("");
  const [codeBusy, setCodeBusy] = useState(false);
  const [deal, setDeal] = useState<Deal | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [phoneWait, setPhoneWait] = useState(false);
  const checked = useRef(false);
  // What each line really costs now, with Deals day and wholesale prices, for exactly these amounts.
  const sig = items.map((i) => `${i.variantId}:${i.qty}`).join(",");
  const slowSig = useDebounced(sig, 250);
  const quoted = useLoad(
    async () =>
      slowSig
        ? {
            sig: slowSig,
            quote: await api<Quote>(`/shops/${code}/quote`, {
              body: {
                lines: slowSig.split(",").map((x) => {
                  const [variantId, qty] = x.split(":").map(Number);
                  return { variantId, qty };
                }),
              },
            }),
          }
        : null,
    [code, slowSig],
  );
  // A shop without delivery is pickup only.
  const fulfilment = shop && (!shop.deliveryEnabled || deliveryOff) ? "pickup" : picked;

  // Delivery areas and fees as they are now: the shop page may have been loaded long ago.
  useEffect(() => {
    if (page) loadShop(code).catch(() => undefined);
    // Once per cart opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  // Bring prices and availability up to date when the cart opens.
  useEffect(() => {
    if (checked.current || items.length === 0) return;
    checked.current = true;
    api<{ lines: CartLine[] }>(`/shops/${code}/cart`, { body: { variantIds: items.map((i) => i.variantId) } })
      .then(({ lines }) => {
        const byId = new Map(lines.map((l) => [l.variantId, l]));
        let changed = false;
        const gone: string[] = [];
        const next = items.flatMap((i) => {
          const l = byId.get(i.variantId);
          if (!l || !l.orderable || !l.inStock) {
            gone.push(i.productName);
            return [];
          }
          if (l.priceSantim !== i.priceSantim) changed = true;
          return [{ ...i, priceSantim: l.priceSantim, productName: l.productName, options: l.options }];
        });
        if (changed || gone.length) {
          onReplace(next);
          // Say which: an item taken out is not a price change.
          setNotice({
            text: [gone.length ? w.removedFromCart(gone.join(", ")) : "", changed ? w.pricesChanged : ""]
              .filter(Boolean)
              .join(" "),
          });
        }
      })
      .catch(() => {});
  }, [items, code, onReplace, w]);

  if (shopData.error && !data) return <Failed text={shopData.error} retry={shopData.reload} />;
  if (!data || !shop) return <Loading />;

  if (items.length === 0) {
    return (
      <div className="app">
        <PageTitle text={w.cart} />
        <p className="empty">{w.cartEmpty}</p>
        <div style={{ padding: "0 16px" }}>
          <button className="pill grey" onClick={() => nav.backTo({ name: "shop", code })}>
            {w.keepShopping}
          </button>
        </div>
      </div>
    );
  }

  const zone = data.zones.find((z) => z.id === zoneId);
  const d = tds();
  const quote = quoted.data?.quote ?? null;
  // An answer for other amounts only keeps the page still; nothing is ordered with it. Without any
  // answer the cart works with its own prices, and the server says so if they are not right.
  const quoting = quoted.data?.sig !== sig && !quoted.error;
  const lineOf = new Map(quote?.lines.map((l) => [l.variantId, l]));
  const unitOf = (i: CartItem) => lineOf.get(i.variantId)?.unitSantim ?? i.priceSantim;
  const offOf = (kind: "deal" | "wholesale") =>
    items.reduce((n, i) => {
      const l = lineOf.get(i.variantId);
      return l?.kind === kind ? n + (l.normalSantim - l.unitSantim) * i.qty : n;
    }, 0);
  const sent = items.map((i) => ({ ...i, priceSantim: unitOf(i) }));
  const subtotal = cartTotal(sent);
  const [dealOff, bulkOff] = [offOf("deal"), offOf("wholesale")];
  // Lines of an item sold from a number of pieces only, still under it.
  const tooFew = quote?.lines.find((l) => l.atLeast !== null && l.pieces < l.atLeast);
  // A code works on items at their normal price only.
  const codeBase = quote && !quoting ? quote.codeSantim : subtotal;
  // Worked out here as the amounts change, by the server's own rule; the server checks it again.
  const dealTooSmall = deal !== null && codeBase < Math.max(1, deal.minSantim);
  const discount = deal && !dealTooSmall ? discountOf(deal, codeBase) : 0;
  // Same rule as the server: free when the items reach the shop's free-delivery amount.
  const freeDelivery = shop.freeDeliveryAboveSantim !== null && subtotal >= shop.freeDeliveryAboveSantim;
  const fee = fulfilment === "delivery" && !freeDelivery ? (zone?.feeSantim ?? 0) : 0;
  // One line each: the owner's delivery time, then how to get free delivery (hidden once it is free).
  const deliveryNotes = [
    shop.deliveryTimeText,
    shop.freeDeliveryAboveSantim !== null && !freeDelivery
      ? w.freeDeliveryFrom(etb(shop.freeDeliveryAboveSantim))
      : null,
  ].filter((n): n is string => Boolean(n));
  const total = subtotal - discount + fee;
  const ready =
    shop.status === "open" &&
    Boolean(me.phone) &&
    (fulfilment === "pickup" || (zone !== undefined && address.trim().length >= 3));

  const askPhone = async () => {
    haptic();
    setPhoneWait(true);
    try {
      const r = await sharePhone(me);
      if (r && "me" in r) setMe(r.me);
      else if (r) setNotice({ text: r.error, error: true });
    } finally {
      setPhoneWait(false);
    }
  };

  const tryCode = async () => {
    if (codeBase === 0) return setCodeError(d.noCodeHere);
    setCodeBusy(true);
    setCodeError(null);
    try {
      const found = await api<Deal>(`/shops/${code}/discount`, {
        body: { code: typedCode, subtotalSantim: codeBase },
      });
      hapticNotify("success");
      setDeal(found);
      setTypedCode("");
    } catch (err) {
      hapticNotify("error");
      setCodeError(err instanceof Error ? err.message : String(err));
    } finally {
      setCodeBusy(false);
    }
  };

  const place = async () => {
    if (!ready || busy || quoting || tooFew) return;
    setBusy(true);
    setNotice(null);
    try {
      // Telegram asks "Allow Yene Store to message you?" once, so order updates can arrive.
      // One copy of "me", updated step by step, so a later change can't undo an earlier one.
      let nextMe = me;
      if (!me.canMessage) {
        const allowed = await askToMessage();
        if (allowed) {
          nextMe = { ...nextMe, canMessage: true };
          setMe(nextMe);
        }
      }
      // If the answer is lost and the buyer taps again (now or after closing the app), the same
      // key goes out and the server gives back the order it already made.
      const clientKey = await checkoutKey(code, sent);
      const order = await api<BuyerOrder>(`/shops/${code}/orders`, {
        body: {
          items: sent.map((i) => ({ variantId: i.variantId, qty: i.qty, priceSantim: i.priceSantim })),
          fulfilment,
          ...(fulfilment === "delivery"
            ? { zoneId, address: address.trim(), deliveryFeeSantim: fee, saveAddress: remember }
            : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(deal && !dealTooSmall ? { discountCode: deal.code, discountSantim: discount } : {}),
          clientKey,
        },
      });
      hapticNotify("success");
      // The order's own address: a checkout sent again gets the first order back, and that is
      // the address the server kept.
      if (fulfilment === "delivery" && remember && order.address)
        setMe({ ...nextMe, savedAddress: order.address });
      await forgetCheckoutKey(code);
      onReplace([]);
      nav.replace({ name: "order", code, id: order.publicId, fresh: true });
    } catch (err) {
      hapticNotify("error");
      // No answer: the order may have been made. A clear "no" from the server: nothing was made.
      if (err instanceof ApiError && err.status === 0) await markCheckoutUncertain(code);
      else if (err instanceof ApiError) await settleCheckoutKey(code);
      if (err instanceof ApiError && err.code === "price_changed" && quote) quoted.reload();
      else if (err instanceof ApiError && err.code === "price_changed") {
        const changed = (err.fields?.changed ?? []) as Array<{ variantId: number; priceSantim: number }>;
        onReplace(
          items.map((i) => {
            const c = changed.find((x) => x.variantId === i.variantId);
            return c ? { ...i, priceSantim: c.priceSantim } : i;
          }),
        );
      }
      // The code ended or was used up meanwhile: take it off and say so; the order can still go.
      if (err instanceof ApiError && err.fields?.discountCode) setDeal(null);
      // Sold out or too few left while the cart was open: take those out (or lower the amount)
      // and name them, so the buyer isn't left guessing which item stopped the order.
      let told = "";
      if (err instanceof ApiError && err.code === "out_of_stock") {
        const goneIds = (err.fields?.variantIds ?? []) as number[];
        const short = (err.fields?.short ?? []) as Array<{ variantId: number; left: number; busy: boolean }>;
        const removed: string[] = [];
        const lowered: string[] = [];
        const next = items.flatMap((i) => {
          const s = short.find((x) => x.variantId === i.variantId);
          if (goneIds.includes(i.variantId) || (s && !s.busy && s.left <= 0)) {
            removed.push(i.productName);
            return [];
          }
          if (s && !s.busy && s.left < i.qty) {
            lowered.push(i.productName);
            return [{ ...i, qty: s.left }];
          }
          return [i];
        });
        if (removed.length || lowered.length) {
          onReplace(next);
          told = [
            removed.length ? w.removedFromCart(removed.join(", ")) : "",
            lowered.length ? w.qtyLowered(lowered.join(", ")) : "",
          ]
            .filter(Boolean)
            .join(" ");
        }
      }
      // The shop changed its delivery or pickup while the cart was open: show what it is now.
      if (err instanceof ApiError && (err.code === "delivery_changed" || err.code === "validation_failed")) {
        await loadShop(code).catch(() => undefined);
      }
      setNotice({ text: told || (err instanceof Error ? err.message : String(err)), error: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app" style={{ paddingBottom: 150 }}>
      <PageTitle text={w.cart} />
      {notice && <Notice text={notice.text} error={notice.error} />}

      <div className="g">
        {items.map((i) => (
          <div className="ci" key={i.variantId}>
            <div className="ph" style={{ display: "grid", placeItems: "center" }}>
              <ProductArt type={shop.type} size={26} />
            </div>
            <div className="m">
              <div className="n">{i.productName}</div>
              {i.options.length > 0 && <div className="v">{i.options.join(" · ")}</div>}
              <div className="pr">
                {lineOf.get(i.variantId)?.kind ? d.each(etb(unitOf(i))) : etb(unitOf(i))}
                {lineOf.get(i.variantId)?.kind === "deal" && (
                  <s className="was">{amount(lineOf.get(i.variantId)!.normalSantim)}</s>
                )}
              </div>
            </div>
            {/* Wholesale amounts are typed: nobody taps + fifty times. */}
            {(lineOf.get(i.variantId)?.maxQty ?? 0) > shop.maxQtyPerItem ? (
              <QtyStepper
                qty={i.qty}
                min={0}
                max={lineOf.get(i.variantId)!.maxQty}
                onQty={(n) => onQty(i.variantId, n)}
              />
            ) : (
              <div className="step">
                <button aria-label="−" onClick={() => onQty(i.variantId, i.qty - 1)}>
                  −
                </button>
                {i.qty}
                <button
                  aria-label="+"
                  disabled={i.qty >= shop.maxQtyPerItem}
                  onClick={() => onQty(i.variantId, Math.min(shop.maxQtyPerItem, i.qty + 1))}
                >
                  +
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      {tooFew && <Notice text={d.needPieces(tooFew.productName, tooFew.atLeast!)} />}
      {quote && !quoting && <AddMoreRows quote={quote} onQty={onQty} />}

      {shop.deliveryEnabled && shop.pickupEnabled && !deliveryOff && (
        <div className="seg">
          <button className={fulfilment === "delivery" ? "s" : ""} onClick={() => setFulfilment("delivery")}>
            {w.delivery}
          </button>
          <button className={fulfilment === "pickup" ? "s" : ""} onClick={() => setFulfilment("pickup")}>
            {w.pickUpAtShop}
          </button>
        </div>
      )}
      {/* Picture 1, screen 4: where, phone and note in one list, each with its colour tile. */}
      <div className="g">
        {fulfilment === "delivery" ? (
          <>
            <label className="it">
              <div className="tile" style={{ background: "#2a78c0" }}>
                <Icon name="pin" size={18} />
              </div>
              <select
                className={`inl${zoneId ? " set" : ""}`}
                aria-label={w.area}
                value={zoneId}
                onChange={(e) => setZoneId(e.target.value ? Number(e.target.value) : "")}
              >
                <option value="">{w.area}</option>
                {data.zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name} · {freeDelivery || z.feeSantim === 0 ? w.free : etb(z.feeSantim)}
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
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={w.addressHint}
                maxLength={300}
              />
            </label>
            <div className="it">
              <div className="tile" style={{ background: "#8e8e93" }}>
                <Icon name="star" size={18} />
              </div>
              <span>{w.rememberAddress}</span>
              <Switch on={remember} label={w.rememberAddress} onChange={setRemember} />
            </div>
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
        <div className="it kv">
          <div className="tile" style={{ background: "#34c759" }}>
            <Icon name="phone" size={18} />
          </div>
          {me.phone ? (
            <>
              <span>{localPhone(me.phone)}</span>
              <em>{w.fromTelegram}</em>
            </>
          ) : (
            <>
              <span style={{ color: "var(--grey)", flex: 1 }}>{w.phone}</span>
              <button
                style={{ color: "var(--a-ink, var(--a))", fontWeight: 600, fontSize: 16 }}
                disabled={phoneWait}
                onClick={() => void askPhone()}
              >
                {phoneWait ? w.phoneWaiting : w.sharePhone}
              </button>
            </>
          )}
        </div>
        <label className="it">
          <div className="tile" style={{ background: "#8e8e93" }}>
            <Icon name="brush" size={18} />
          </div>
          <input
            className="inl"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={w.noteShort}
            maxLength={500}
          />
        </label>
      </div>
      {fulfilment === "delivery" && deliveryNotes.length > 0 && (
        <p className="gl" style={{ marginTop: -10 }}>
          {deliveryNotes.map((n) => (
            <span key={n} style={{ display: "block" }}>
              {n}
            </span>
          ))}
        </p>
      )}

      <div className="gl">{w.payment}</div>
      <div className="g">
        <div className="it">
          <div className="tile" style={{ background: "#34c759" }}>
            <Icon name="cash" size={18} />
          </div>
          <span>{w.cashOnDelivery}</span>
          <span style={{ color: "var(--a-ink, var(--a))", flex: "none", display: "grid" }}>
            <Icon name="check" size={20} />
          </span>
        </div>
      </div>

      {(data.hasCodes || deal) && (
        <div className="g">
          {deal ? (
            <div className="it tall">
              <div className="tile" style={{ background: "#ff9500" }}>
                <Icon name="tag" size={18} />
              </div>
              <span>
                <b className="dcode">{deal.code}</b>
                <small className="sub">
                  {codeBase === 0
                    ? d.noCodeHere
                    : dealTooSmall
                      ? tp().forOrders(etb(deal.minSantim))
                      : offSays(deal)}
                </small>
              </span>
              <button className="lnk" onClick={() => setDeal(null)}>
                {tp().remove}
              </button>
            </div>
          ) : (
            <label className="it">
              <div className="tile" style={{ background: "#ff9500" }}>
                <Icon name="tag" size={18} />
              </div>
              <input
                className="inl dcode"
                aria-label={tp().haveCode}
                placeholder={tp().haveCode}
                autoCapitalize="characters"
                autoComplete="off"
                maxLength={20}
                value={typedCode}
                onChange={(e) => {
                  setTypedCode(e.target.value.toUpperCase());
                  setCodeError(null);
                }}
              />
              {typedCode.trim() && (
                <button className="lnk" disabled={codeBusy} onClick={() => void tryCode()}>
                  {codeBusy ? w.loading : tp().apply}
                </button>
              )}
            </label>
          )}
        </div>
      )}
      {codeError && <Notice text={codeError} error />}

      <div className="tot p1">
        <span>{w.subtotal}</span>
        <span>{etb(subtotal + dealOff + bulkOff)}</span>
      </div>
      {bulkOff > 0 && (
        <div className="tot p1">
          <span>{d.wholesaleOffTotal}</span>
          <span>− {etb(bulkOff)}</span>
        </div>
      )}
      {dealOff > 0 && (
        <div className="tot p1">
          <span>{d.dealOffTotal}</span>
          <span>− {etb(dealOff)}</span>
        </div>
      )}
      {discount > 0 && (
        <div className="tot p1">
          <span>{tp().discount}</span>
          <span>− {etb(discount)}</span>
        </div>
      )}
      {fulfilment === "delivery" && (
        <div className="tot p1">
          <span>{w.deliveryFee}</span>
          <span>{freeDelivery || (zone && fee === 0) ? w.free : zone ? etb(fee) : "—"}</span>
        </div>
      )}

      <p className="lead" style={{ textAlign: "center" }}>
        <button className="linkb" onClick={() => nav.backTo({ name: "shop", code })}>
          {w.keepShopping}
        </button>
      </p>

      <div className="bar col">
        <button
          className="pill blue"
          disabled={
            !ready || busy || quoting || Boolean(tooFew) || paused || (deliveryOff && !shop.pickupEnabled)
          }
          onClick={() => void place()}
        >
          {busy ? w.loading : w.placeOrder(etb(total))}
        </button>
        {shop.status !== "open" ? (
          <p>{w.closed}</p>
        ) : paused ? (
          <p>{w.orderingPaused}</p>
        ) : deliveryOff && shop.deliveryEnabled ? (
          <p>{shop.pickupEnabled ? w.deliveryPausedPickup : w.deliveryPaused}</p>
        ) : !me.phone ? (
          // The button is pale: say what is still needed, the first thing first.
          <p>{w.needPhone}</p>
        ) : fulfilment === "delivery" && zone === undefined ? (
          <p>{w.needArea}</p>
        ) : fulfilment === "delivery" && address.trim().length < 3 ? (
          <p>{w.needAddress}</p>
        ) : null}
      </div>
    </div>
  );
}

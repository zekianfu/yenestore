import { useCallback, useEffect, useRef, useState } from "react";
import type { Nav } from "../App";
import { Heart } from "../components/Heart";
import { Icon, ProductArt } from "../components/Icon";
import { api, ApiError, type BuyerOrder, type MarketOrder, type Me } from "../lib/api";
import {
  feeFor,
  orderAgain,
  tidy,
  unticked,
  useBasket,
  zoneFor,
  type Basket,
  type Carts,
  type OpenPart,
  type PartLine,
} from "../lib/basket";
import {
  addToCart,
  afterOrder,
  cartFull,
  afterNoStock,
  checkoutKey,
  forgetCheckoutKey,
  markCheckoutUncertain,
  settleCheckoutKey,
  type CartItem,
} from "../lib/cart";
import { localPhone } from "../lib/admin";
import { discountOf, offSays, type DiscountCode } from "../lib/discounts";
import { t } from "../lib/i18n";
import { tb } from "../lib/i18n-buy";
import { tds } from "../lib/i18n-deals";
import { tp } from "../lib/i18n-page";
import { kindFor, useKinds } from "../lib/kinds";
import { errorText, orderChip, useLoad, useOffFeatures, when } from "../lib/load";
import { amount, etb } from "../lib/money";
import { sharePhone } from "../lib/phone";
import { useRemembered } from "../lib/remember";
import type { SavedItem } from "../lib/saved";
import { askToMessage, haptic, hapticNotify } from "../lib/telegram";
import { AlertsList } from "./AlertViews";
import { Chev, Failed, ItemThumb, Loading, Notice, PageTitle, Toast } from "./common";
import { Switch } from "./DeliveryView";
import { MyGroups } from "./GroupViews";
import { ShopCircle } from "./MarketViews";
import { Seal } from "./VerifyViews";
import { QtyStepper } from "./WholesaleViews";
import { useSealsOn } from "../lib/seal";

/**
 * Around the search (2 Jan 2027, design-renders-2027-01-01-search/4-buy.png): saved items, one cart
 * for all shops with one checkout, and the orders of every shop. Each shop still gets its own order.
 */

type Update = (code: string, fn: (items: CartItem[]) => CartItem[]) => void;

// ── Saved ────────────────────────────────────────────────────

export function SavedView({ nav, onAdd, carts }: { nav: Nav; onAdd: Update; carts: Carts }) {
  const b = tb();
  const w = t();
  const kinds = useKinds();
  const alertsOff = useOffFeatures().has("alerts");
  const [tab, setTab] = useRemembered<"items" | "searches">("saved:tab", "items");
  const list = useLoad(() => api<{ on: boolean; items: SavedItem[] }>("/saved"), []);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const keyOf = (p: SavedItem) => `${p.shop.code}/${p.publicId}`;
  const change = (p: SavedItem, to: Partial<SavedItem> | null) =>
    list.setData(
      (d) =>
        d && {
          ...d,
          items: d.items.flatMap((x) => (keyOf(x) !== keyOf(p) ? [x] : to ? [{ ...x, ...to }] : [])),
        },
    );
  const open = (p: SavedItem) =>
    nav.go({ name: "product", code: p.shop.code, id: p.publicId, from: "market" });
  const add = (p: SavedItem) => {
    haptic("medium");
    const only = p.only!;
    if (cartFull(carts[p.shop.code] ?? [], [only.id])) return setToast(w.cartFull);
    unticked.delete(only.id);
    onAdd(p.shop.code, (items) =>
      addToCart(
        items,
        {
          variantId: only.id,
          qty: 1,
          priceSantim: p.priceFrom,
          productName: p.name,
          productPublicId: p.publicId,
          options: only.options,
        },
        // The cart page lowers it to what the shop allows, as it does for stock.
        p.left ?? 1000,
      ),
    );
    setToast(w.added);
  };
  const tellBack = async (p: SavedItem) => {
    haptic();
    setError("");
    const on = !p.wantBack;
    change(p, { wantBack: on });
    try {
      if (on) await askToMessage();
      await api(`/saved/${p.shop.code}/${p.publicId}/back`, { method: "PUT", body: { on } });
    } catch (err) {
      change(p, { wantBack: !on });
      setError(errorText(err));
    }
  };
  const d = list.data;
  return (
    <div className="app">
      <PageTitle text={b.saved} />
      {!alertsOff && (
        <div className="seg" style={{ marginTop: 12 }}>
          <button className={tab === "items" ? "s" : ""} onClick={() => setTab("items")}>
            {b.items}
          </button>
          <button className={tab === "searches" ? "s" : ""} onClick={() => setTab("searches")}>
            {b.searches}
          </button>
        </div>
      )}
      {error && <Notice text={error} error />}
      {tab === "searches" && !alertsOff ? (
        <AlertsList nav={nav} aboveTabs />
      ) : list.error ? (
        <Failed text={list.error} retry={list.reload} />
      ) : !d ? (
        <Loading />
      ) : !d.on ? (
        <Notice text={b.savedOff} />
      ) : d.items.length === 0 ? (
        <p className="empty">{b.nothingSaved}</p>
      ) : (
        <div className="g">
          {d.items.map((p) => {
            const cheaper = p.wasSantim - p.priceFrom;
            const asks = kindFor(p.shop.type, kinds)?.mode === "ask";
            const out = p.left === 0 && !asks;
            return (
              <div className="sv" key={keyOf(p)}>
                <button className="ph" aria-label={p.name} onClick={() => open(p)}>
                  <ProductArt src={p.photo} type={p.shop.type} size={38} />
                </button>
                <div className="m">
                  <button className="n" onClick={() => open(p)}>
                    {p.name}
                  </button>
                  <div className="p">
                    {etb(p.priceFrom)}
                    {cheaper > 0 && <s className="was">{amount(p.wasSantim)}</s>}
                  </div>
                  {out ? (
                    <div className="v">{w.soldOut}</div>
                  ) : cheaper > 0 ? (
                    <div className="v good">{b.cheaper(etb(cheaper))}</div>
                  ) : p.left !== null && !asks ? (
                    <div className="v low">{b.onlyLeft(p.left)}</div>
                  ) : (
                    <div className="v">{p.shop.name}</div>
                  )}
                  {out ? (
                    <button className="mini grey" aria-pressed={p.wantBack} onClick={() => void tellBack(p)}>
                      {p.wantBack ? b.willTell : b.tellBack}
                    </button>
                  ) : p.only && !asks ? (
                    <button className="mini" onClick={() => add(p)}>
                      {w.addToCart}
                    </button>
                  ) : (
                    <button className="mini" onClick={() => open(p)}>
                      {asks ? b.seeItem : b.choose}
                    </button>
                  )}
                </div>
                <Heart
                  code={p.shop.code}
                  id={p.publicId}
                  className="heart"
                  onFail={setError}
                  onChange={(on) => !on && change(p, null)}
                />
              </div>
            );
          })}
        </div>
      )}
      {toast && <Toast text={toast} onDone={() => setToast("")} />}
    </div>
  );
}

// ── The cart of all shops ────────────────────────────────────

const filled = (carts: Carts): Carts =>
  Object.fromEntries(Object.entries(carts).filter(([, items]) => items.length > 0));
const partOf = (basket: Basket, code: string, ticked: boolean) =>
  basket.find((x) => x.part.code === code && x.ticked === ticked)?.part;
const openOf = (basket: Basket, code: string): OpenPart | null => {
  const p = partOf(basket, code, true) ?? partOf(basket, code, false);
  return p && !p.gone ? p : null;
};
/** Every line of a shop's part, ticked or not, by version. */
const linesOf = (basket: Basket, code: string) =>
  new Map(
    basket.flatMap((x) =>
      x.part.code === code && !x.part.gone ? x.part.quote.lines.map((l) => [l.variantId, l] as const) : [],
    ),
  );

/** Takes out what can't be ordered any more, and says which. */
function useTidy(carts: Carts, basket: Basket | null, fresh: boolean, onUpdate: Update) {
  const w = t();
  const [told, setTold] = useState("");
  const [seen, setSeen] = useState<Basket | null>(null);
  // Said once for each answer, and kept on the page while the cart loads again without them.
  if (basket && fresh && basket !== seen) {
    setSeen(basket);
    const r = tidy(carts, basket);
    if (r.removed.length || r.lowered.length)
      setTold(
        [
          r.removed.length ? w.removedFromCart(r.removed.join(", ")) : "",
          r.lowered.length ? w.qtyLowered(r.lowered.join(", ")) : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
  }
  useEffect(() => {
    if (!basket || !fresh) return;
    for (const [code, items] of Object.entries(tidy(carts, basket).changed)) onUpdate(code, () => items);
  }, [carts, basket, fresh, onUpdate]);
  return told;
}

export function MarketCartView({
  carts: all,
  ready,
  missing,
  nav,
  onUpdate,
}: {
  carts: Carts;
  /** False until the carts saved on this phone are read. */
  ready: boolean;
  /** Names an old order had that aren't sold now ("Order again"). */
  missing?: string[];
  nav: Nav;
  onUpdate: Update;
}) {
  const w = t();
  const b = tb();
  const seals = useSealsOn();
  const off = useOffFeatures();
  const [, redraw] = useState(0);
  const carts = filled(all);
  const { parts: basket, fresh, error, reload } = useBasket(carts, unticked);
  const told = useTidy(all, basket, fresh, onUpdate);
  const codes = Object.keys(carts).sort();
  if (ready && codes.length === 0)
    return (
      <div className="app">
        <PageTitle text={w.cart} />
        {told && <Notice text={told} />}
        {missing?.length ? <Notice text={b.notSoldNow(missing.join(", "))} /> : null}
        <p className="empty">{w.cartEmpty}</p>
      </div>
    );
  if (!ready || !basket)
    return error ? (
      <Failed text={error} retry={reload} />
    ) : (
      <div className="app">
        <PageTitle text={w.cart} />
        <Loading />
      </div>
    );

  const taking = (p: OpenPart | null) => p?.shop.status === "open";
  const wanted = codes.flatMap((c) => {
    const p = partOf(basket, c, true);
    return p && !p.gone && taking(p) ? [p] : [];
  });
  const items = wanted.reduce((n, p) => n + p.quote.subtotalSantim, 0);
  const sent = wanted.filter((p) => p.shop.deliveryEnabled && p.zones.length > 0 && !off.has("delivery"));
  const fees = sent.map((p) => feeFor(p, zoneFor(p, undefined, null)));
  const fee = fees.includes(null) ? null : fees.reduce<number>((n, f) => n + f!, 0);
  const tick = (i: CartItem) => {
    haptic();
    if (!unticked.delete(i.variantId)) unticked.add(i.variantId);
    redraw((n) => n + 1);
  };
  return (
    <div className="app cart-all">
      <PageTitle text={w.cart} />
      {told && <Notice text={told} />}
      {missing?.length ? <Notice text={b.notSoldNow(missing.join(", "))} /> : null}
      {error && <Notice text={error} error />}
      {codes.map((code) => {
        const part = openOf(basket, code);
        const mine = partOf(basket, code, true);
        const lines = linesOf(basket, code);
        const open = taking(part);
        return (
          <div className="g" key={code}>
            <button className="cshop" onClick={() => nav.go({ name: "shop", code })}>
              {part && <ShopCircle shop={part.shop} size={28} />}
              <b>{part?.shop.name ?? code}</b>
              {seals && part?.shop.verified && <Seal size={15} />}
              <em>
                {!part ? "" : !open ? b.shopClosed : etb(mine && !mine.gone ? mine.quote.subtotalSantim : 0)}
              </em>
            </button>
            {carts[code]!.map((i) => (
              <CartLine
                key={i.variantId}
                i={i}
                line={lines.get(i.variantId)}
                type={part?.shop.type ?? ""}
                most={part?.shop.maxQtyPerItem ?? i.qty}
                ticked={open && !unticked.has(i.variantId)}
                canTick={open}
                onTick={() => tick(i)}
                onOpen={() => nav.go({ name: "product", code, id: i.productPublicId, from: "market" })}
                onQty={(n) =>
                  onUpdate(code, (list) =>
                    n <= 0
                      ? list.filter((x) => x.variantId !== i.variantId)
                      : list.map((x) => (x.variantId === i.variantId ? { ...x, qty: n } : x)),
                  )
                }
              />
            ))}
          </div>
        );
      })}
      {wanted.length > 0 && (
        <>
          <div className="tot p1">
            <span>{w.subtotal}</span>
            <span>{etb(items)}</span>
          </div>
          {sent.length > 0 && (
            <div className="tot p1">
              <span>{b.delivery(sent.length)}</span>
              <span>{fee === null ? b.nextStep : fee === 0 ? w.free : etb(fee)}</span>
            </div>
          )}
          {codes.length > 1 && <p className="foot">{b.ownOrder}</p>}
        </>
      )}
      <div className="bar col ontabs">
        {wanted.length === 0 && codes.length > 0 && <p>{b.pickOne}</p>}
        {off.has("ordering") && <p>{w.orderingPaused}</p>}
        <button
          className="pill blue"
          disabled={!fresh || wanted.length === 0 || off.has("ordering")}
          onClick={() => {
            haptic();
            nav.go({ name: "marketCheckout" });
          }}
        >
          {b.go(etb(items + (fee ?? 0)))}
        </button>
      </div>
    </div>
  );
}

function CartLine({
  i,
  line,
  type,
  most,
  ticked,
  canTick,
  onTick,
  onOpen,
  onQty,
}: {
  i: CartItem;
  line?: PartLine;
  type: string;
  most: number;
  ticked: boolean;
  canTick: boolean;
  onTick: () => void;
  onOpen: () => void;
  onQty: (n: number) => void;
}) {
  const b = tb();
  const unit = line?.unitSantim ?? i.priceSantim;
  const top = line?.maxQty ?? most;
  return (
    <div className={`ci tk${ticked ? "" : " off"}`}>
      <button
        className={`tick${ticked ? " on" : ""}`}
        role="checkbox"
        aria-checked={ticked}
        aria-label={b.tick(i.productName)}
        disabled={!canTick}
        onClick={onTick}
      >
        {ticked && <Icon name="check" size={15} stroke={2.6} />}
      </button>
      <button className="ph" aria-label={i.productName} onClick={onOpen}>
        <ProductArt src={line?.photo} type={type} size={26} />
      </button>
      <div className="m">
        <div className="n">{line?.productName ?? i.productName}</div>
        {i.options.length > 0 && <div className="v">{i.options.join(" · ")}</div>}
        <div className="pr">
          {line?.kind ? tds().each(etb(unit)) : etb(unit)}
          {line?.kind === "deal" && <s className="was">{amount(line.normalSantim)}</s>}
        </div>
      </div>
      {/* Wholesale amounts are typed: nobody taps + fifty times. */}
      {top > most ? (
        <QtyStepper qty={i.qty} min={0} max={top} onQty={onQty} />
      ) : (
        <div className="step">
          <button
            aria-label={i.qty === 1 ? b.remove(i.productName) : "−"}
            onClick={() => (haptic(), onQty(i.qty - 1))}
          >
            −
          </button>
          {i.qty}
          <button
            aria-label="+"
            disabled={i.qty >= Math.min(top, line?.left ?? Infinity)}
            onClick={() => (haptic(), onQty(i.qty + 1))}
          >
            +
          </button>
        </div>
      )}
    </div>
  );
}

// ── Checkout for several shops ───────────────────────────────

type Deal = Pick<DiscountCode, "code" | "percent" | "amountSantim" | "minSantim">;
/** What the buyer chose for one shop. */
interface Choice {
  way?: "delivery" | "pickup";
  zone?: number;
  deal?: Deal | null;
  error?: string;
}
export interface Placed {
  code: string;
  id: string;
  number: number;
  shop: string;
  totalSantim: number;
}

export function MarketCheckoutView({
  carts: all,
  ready,
  me,
  setMe,
  nav,
  onUpdate,
}: {
  carts: Carts;
  ready: boolean;
  me: Me;
  setMe: (me: Me) => void;
  nav: Nav;
  onUpdate: Update;
}) {
  const w = t();
  const b = tb();
  const d = tds();
  const off = useOffFeatures();
  const deliveryOff = off.has("delivery");
  const ticked = Object.fromEntries(
    Object.entries(all)
      .map(([c, items]) => [c, items.filter((i) => !unticked.has(i.variantId))] as const)
      .filter(([, items]) => items.length > 0),
  );
  const { parts: basket, fresh, error, reload } = useBasket(ticked, unticked);
  const told = useTidyTicked(all, basket, fresh, onUpdate);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [areaName, setAreaName] = useState<string | null>(null);
  const [address, setAddress] = useState(me.savedAddress ?? "");
  const [remember, setRemember] = useState(true);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [phoneWait, setPhoneWait] = useState(false);
  const [notice, setNotice] = useState("");
  const [done, setDone] = useState<Placed[]>([]);
  const placing = useRef(false);
  const choose = (code: string, to: Partial<Choice>) =>
    setChoices((s) => ({ ...s, [code]: { ...s[code], ...to } }));

  if (!ready || !basket)
    return error ? (
      <Failed text={error} retry={reload} />
    ) : (
      <div className="app">
        <PageTitle text={b.checkout} />
        <Loading />
      </div>
    );

  const shops = basket.flatMap(({ part }) => {
    if (part.gone || part.shop.status !== "open" || !ticked[part.code]) return [];
    const c = choices[part.code] ?? {};
    const delivers = part.shop.deliveryEnabled && !deliveryOff;
    const way = !delivers ? "pickup" : !part.shop.pickupEnabled ? "delivery" : (c.way ?? "delivery");
    const zoneId = way === "delivery" ? zoneFor(part, c.zone, areaName) : null;
    const { subtotalSantim: items, codeSantim } = part.quote;
    const small = !!c.deal && codeSantim < Math.max(1, c.deal.minSantim);
    const discount = c.deal && !small ? discountOf(c.deal, codeSantim) : 0;
    // Nothing is guessed here: without an area there is no fee yet.
    const fee = way === "delivery" ? (zoneId === null ? 0 : (feeFor(part, zoneId) ?? 0)) : 0;
    const lines = new Map(part.quote.lines.map((l) => [l.variantId, l]));
    const sent = ticked[part.code]!.map((i) => ({
      ...i,
      priceSantim: lines.get(i.variantId)?.unitSantim ?? i.priceSantim,
    }));
    const tooFew = part.quote.lines.find((l) => l.atLeast !== null && l.pieces < l.atLeast);
    return [{ part, c, way, zoneId, items, codeSantim, small, discount, fee, sent, tooFew, delivers }];
  });
  type Row = (typeof shops)[number];
  const sum = (f: (r: Row) => number) => shops.reduce((n, r) => n + f(r), 0);
  const total = sum((r) => r.items - r.discount + r.fee);
  const delivered = shops.filter((r) => r.way === "delivery");
  const noWay = shops.find((r) => r.way === "pickup" && !r.part.shop.pickupEnabled);
  const noArea = delivered.find((r) => r.zoneId === null);
  const tooFew = shops.find((r) => r.tooFew)?.tooFew;
  // The first thing still missing, in the words under the button.
  const needs = off.has("ordering")
    ? w.orderingPaused
    : noWay
      ? `${noWay.part.shop.name}: ${w.deliveryPaused}`
      : !me.phone
        ? w.needPhone
        : noArea
          ? b.areaFor(noArea.part.shop.name)
          : delivered.length > 0 && address.trim().length < 3
            ? w.needAddress
            : tooFew
              ? d.needPieces(tooFew.productName, tooFew.atLeast!)
              : "";

  const askPhone = async () => {
    haptic();
    setPhoneWait(true);
    try {
      const r = await sharePhone(me);
      if (r && "me" in r) setMe(r.me);
      else if (r) setNotice(r.error);
    } finally {
      setPhoneWait(false);
    }
  };

  /** One shop's order, the same way the shop's own cart sends it. */
  const placeOne = async (r: Row): Promise<{ order: BuyerOrder } | { error: string; stop: boolean }> => {
    const code = r.part.code;
    try {
      const clientKey = await checkoutKey(code, r.sent);
      const order = await api<BuyerOrder>(`/shops/${code}/orders`, {
        body: {
          items: r.sent.map((i) => ({ variantId: i.variantId, qty: i.qty, priceSantim: i.priceSantim })),
          fulfilment: r.way,
          ...(r.way === "delivery"
            ? { zoneId: r.zoneId, address: address.trim(), deliveryFeeSantim: r.fee, saveAddress: remember }
            : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(r.discount > 0 ? { discountCode: r.c.deal!.code, discountSantim: r.discount } : {}),
          clientKey,
        },
      });
      await forgetCheckoutKey(code);
      onUpdate(code, (items) => afterOrder(items, r.sent, order.items));
      return { order };
    } catch (err) {
      const lost = err instanceof ApiError && err.status === 0;
      // No answer: the order may have been made. A clear "no": nothing was made.
      if (lost) await markCheckoutUncertain(code);
      else if (err instanceof ApiError) await settleCheckoutKey(code);
      if (err instanceof ApiError && err.fields?.discountCode) choose(code, { deal: null });
      let said = errorText(err);
      if (err instanceof ApiError && err.code === "out_of_stock") {
        const f = afterNoStock(all[code] ?? [], err);
        if (f.removed.length || f.lowered.length) {
          onUpdate(code, (items) => afterNoStock(items, err).items);
          said = [
            f.removed.length ? w.removedFromCart(f.removed.join(", ")) : "",
            f.lowered.length ? w.qtyLowered(f.lowered.join(", ")) : "",
          ]
            .filter(Boolean)
            .join(" ");
        }
      }
      return { error: said, stop: lost };
    }
  };

  const place = async () => {
    if (placing.current || needs || !fresh || shops.length === 0) return;
    placing.current = true;
    setBusy(true);
    setNotice("");
    try {
      let nextMe = me;
      if (!me.canMessage && (await askToMessage())) {
        nextMe = { ...nextMe, canMessage: true };
        setMe(nextMe);
      }
      const placed = [...done];
      let failed = false;
      // One after the other: a buyer whose first order is refused for their account sees it at once.
      for (const r of shops) {
        choose(r.part.code, { error: undefined });
        const a = await placeOne(r);
        if ("order" in a) {
          placed.push({
            code: r.part.code,
            id: a.order.publicId,
            number: a.order.number,
            shop: r.part.shop.name,
            totalSantim: a.order.totalSantim,
          });
          setDone([...placed]);
          if (r.way === "delivery" && remember && a.order.address) {
            nextMe = { ...nextMe, savedAddress: a.order.address };
            setMe(nextMe);
          }
        } else {
          failed = true;
          choose(r.part.code, { error: a.error });
          if (a.stop) break;
        }
      }
      if (!failed) {
        hapticNotify("success");
        if (placed.length === 1)
          nav.replace({ name: "order", code: placed[0]!.code, id: placed[0]!.id, fresh: true });
        else nav.replace({ name: "marketOrdered", orders: placed });
        return;
      }
      hapticNotify("error");
      if (placed.length > 0) setNotice(b.someLeft);
      // Prices, fees and stock as they are now.
      reload();
    } finally {
      placing.current = false;
      setBusy(false);
    }
  };

  if (shops.length === 0 && done.length === 0)
    return (
      <div className="app">
        <PageTitle text={b.checkout} />
        {told && <Notice text={told} />}
        <p className="empty">{w.cartEmpty}</p>
      </div>
    );

  return (
    <div className="app" style={{ paddingBottom: 150 }}>
      <PageTitle text={b.checkout} />
      {told && <Notice text={told} />}
      {notice && <Notice text={notice} error />}
      {error && <Notice text={error} error />}
      {done.length > 0 && <PlacedList orders={done} nav={nav} />}

      <div className="gl">{b.you}</div>
      <div className="g">
        {delivered.length > 0 && (
          <>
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
              <button className="lnk" disabled={phoneWait} onClick={() => void askPhone()}>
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
        <div className="it">
          <div className="tile" style={{ background: "#34c759" }}>
            <Icon name="cash" size={18} />
          </div>
          <span>{w.cashOnDelivery}</span>
        </div>
      </div>

      {shops.map((r) => {
        const { part, c } = r;
        const code = part.code;
        return (
          <div key={code}>
            <div className="g">
              <div className="cshop">
                <ShopCircle shop={part.shop} size={28} />
                <b>{part.shop.name}</b>
                <em>{etb(r.items)}</em>
              </div>
              <div className="it tall">
                <span>
                  {r.sent.map((i) => `${i.qty} × ${i.productName}`).join(", ")}
                  {part.shop.deliveryTimeText && r.way === "delivery" && (
                    <small className="sub">{part.shop.deliveryTimeText}</small>
                  )}
                </span>
              </div>
              {r.delivers && part.shop.pickupEnabled && (
                <div className="it segrow">
                  <div className="seg">
                    {(["delivery", "pickup"] as const).map((x) => (
                      <button
                        key={x}
                        className={r.way === x ? "s" : ""}
                        onClick={() => choose(code, { way: x })}
                      >
                        {x === "delivery" ? w.delivery : w.pickUpAtShop}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {r.way === "delivery" ? (
                <label className="it">
                  <div className="tile" style={{ background: "#2a78c0" }}>
                    <Icon name="pin" size={18} />
                  </div>
                  <select
                    className={`inl${r.zoneId ? " set" : ""}`}
                    aria-label={`${part.shop.name}: ${w.area}`}
                    value={r.zoneId ?? ""}
                    onChange={(e) => {
                      const zone = part.zones.find((z) => z.id === Number(e.target.value));
                      choose(code, { zone: zone?.id });
                      if (zone) setAreaName(zone.name);
                    }}
                  >
                    <option value="" disabled={r.zoneId !== null}>
                      {w.area}
                    </option>
                    {part.zones.map((z) => {
                      const fee = feeFor(part, z.id)!;
                      return (
                        <option key={z.id} value={z.id}>
                          {z.name} · {fee === 0 ? w.free : etb(fee)}
                        </option>
                      );
                    })}
                  </select>
                  <Chev />
                </label>
              ) : (
                <div className="it tall">
                  <div className="tile" style={{ background: "#2a78c0" }}>
                    <Icon name="pin" size={18} />
                  </div>
                  <span>
                    {part.shop.pickupAddress ?? part.shop.name}
                    {part.shop.pickupHours && <small className="sub">{part.shop.pickupHours}</small>}
                  </span>
                </div>
              )}
              {(part.hasCodes || c.deal) && (
                <CodeRow
                  code={code}
                  base={r.codeSantim}
                  deal={c.deal ?? null}
                  small={r.small}
                  onDeal={(deal) => choose(code, { deal, error: undefined })}
                  onError={(text) => choose(code, { error: text })}
                />
              )}
            </div>
            {c.error && <Notice text={c.error} error />}
          </div>
        );
      })}

      <div className="tot p1">
        <span>{w.subtotal}</span>
        <span>{etb(sum((r) => r.items))}</span>
      </div>
      {sum((r) => r.discount) > 0 && (
        <div className="tot p1">
          <span>{tp().discount}</span>
          <span>− {etb(sum((r) => r.discount))}</span>
        </div>
      )}
      {delivered.length > 0 && (
        <div className="tot p1">
          <span>{b.delivery(delivered.length)}</span>
          <span>{noArea ? "—" : sum((r) => r.fee) === 0 ? w.free : etb(sum((r) => r.fee))}</span>
        </div>
      )}
      {shops.length > 1 && <p className="foot">{b.ownOrder}</p>}

      <div className="bar col">
        <button
          className="pill blue"
          disabled={busy || !fresh || !!needs || shops.length === 0}
          onClick={() => void place()}
        >
          {busy ? w.loading : b.place(shops.length, etb(total))}
        </button>
        {needs && <p>{needs}</p>}
      </div>
    </div>
  );
}

/** The same as in the cart, with only the ticked items asked about: the others are left alone. */
function useTidyTicked(all: Carts, basket: Basket | null, fresh: boolean, onUpdate: Update) {
  const update = useCallback<Update>(
    (code, fn) =>
      onUpdate(code, (items) => {
        const kept = new Map(fn(items).map((i) => [i.variantId, i]));
        return items.flatMap((i) => (unticked.has(i.variantId) ? [i] : (kept.get(i.variantId) ?? [])));
      }),
    [onUpdate],
  );
  const ticked = Object.fromEntries(
    Object.entries(all).map(([c, items]) => [c, items.filter((i) => !unticked.has(i.variantId))]),
  );
  return useTidy(ticked, basket, fresh, update);
}

function CodeRow({
  code,
  base,
  deal,
  small,
  onDeal,
  onError,
}: {
  code: string;
  base: number;
  deal: Deal | null;
  /** The items are under the code's smallest order. */
  small: boolean;
  onDeal: (d: Deal | null) => void;
  onError: (text: string) => void;
}) {
  const w = t();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const use = async () => {
    if (base === 0) return onError(tds().noCodeHere);
    setBusy(true);
    try {
      onDeal(await api<Deal>(`/shops/${code}/discount`, { body: { code: typed, subtotalSantim: base } }));
      hapticNotify("success");
      setTyped("");
    } catch (err) {
      hapticNotify("error");
      onError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const tile = (
    <div className="tile" style={{ background: "#ff9500" }}>
      <Icon name="tag" size={18} />
    </div>
  );
  return deal ? (
    <div className="it tall">
      {tile}
      <span>
        <b className="dcode">{deal.code}</b>
        <small className="sub">
          {base === 0 ? tds().noCodeHere : small ? tp().forOrders(etb(deal.minSantim)) : offSays(deal)}
        </small>
      </span>
      <button className="lnk" onClick={() => onDeal(null)}>
        {tp().remove}
      </button>
    </div>
  ) : (
    <label className="it">
      {tile}
      <input
        className="inl dcode"
        aria-label={tp().haveCode}
        placeholder={tp().haveCode}
        autoCapitalize="characters"
        autoComplete="off"
        maxLength={20}
        value={typed}
        onChange={(e) => setTyped(e.target.value.toUpperCase())}
      />
      {typed.trim() && (
        <button className="lnk" disabled={busy} onClick={() => void use()}>
          {busy ? w.loading : tp().apply}
        </button>
      )}
    </label>
  );
}

function PlacedList({ orders, nav }: { orders: Placed[]; nav: Nav }) {
  const w = t();
  return (
    <div className="g">
      {orders.map((o) => (
        <button
          className="it tall"
          key={`${o.code}/${o.id}`}
          onClick={() => nav.go({ name: "order", code: o.code, id: o.id })}
        >
          <div className="tile" style={{ background: "#34c759" }}>
            <Icon name="check" size={18} />
          </div>
          <span>
            {o.shop}
            <small className="sub">
              {w.orderNumber(o.number)} · {etb(o.totalSantim)}
            </small>
          </span>
          <Chev />
        </button>
      ))}
    </div>
  );
}

/** After a checkout with several shops: every order, each with its own page. */
export function OrderedView({ orders, me, nav }: { orders: Placed[]; me: Me; nav: Nav }) {
  const b = tb();
  return (
    <div className="app">
      <PageTitle text={b.ordered(orders.length)} />
      <div className="done">
        <div className="ring">
          <Icon name="check" size={34} stroke={2.4} />
        </div>
        <h1>{b.ordered(orders.length)}</h1>
        <p>{me.canMessage ? b.orderedSub : b.orderedSubNoChat}</p>
      </div>
      <PlacedList orders={orders} nav={nav} />
      <div className="bar">
        <button className="pill blue" onClick={() => nav.backTo({ name: "marketOrders" })}>
          {b.myOrders}
        </button>
      </div>
    </div>
  );
}

// ── The orders of every shop ─────────────────────────────────

const FILTERS = ["all", "onTheWay", "delivered", "problems"] as const;
type Filter = (typeof FILTERS)[number];
const inFilter: Record<Filter, (o: MarketOrder) => boolean> = {
  all: () => true,
  onTheWay: (o) => o.status !== "delivered" && o.status !== "cancelled",
  delivered: (o) => o.status === "delivered",
  problems: (o) => o.problem !== null,
};

export function MarketOrdersView({ nav, onUpdate, carts }: { nav: Nav; onUpdate: Update; carts: Carts }) {
  const w = t();
  const b = tb();
  const [filter, setFilter] = useRemembered<Filter>("orders:filter", "all");
  const list = useLoad(() => api<{ orders: MarketOrder[] }>("/market/orders"), []);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const again = async (o: MarketOrder) => {
    haptic("medium");
    setBusy(o.publicId);
    setNotice("");
    try {
      const r = await orderAgain(o.shop.code, o.publicId, onUpdate, carts[o.shop.code] ?? []);
      if (r.full) setNotice(w.cartFull);
      else if (r.added === 0) setNotice(b.noneLeft);
      else nav.go({ name: "marketCart", ...(r.missing.length ? { missing: r.missing } : {}) });
    } catch (err) {
      hapticNotify("error");
      setNotice(errorText(err));
    } finally {
      setBusy("");
    }
  };
  if (list.error) return <Failed text={list.error} retry={list.reload} />;
  if (!list.data) return <Loading />;
  const all = list.data.orders;
  const shown = all.filter(inFilter[filter]);
  return (
    <div className="app">
      <PageTitle text={w.myOrders} />
      {all.length > 0 && (
        <div className="chips" style={{ paddingTop: 12 }}>
          {FILTERS.map((f) => (
            <button
              key={f}
              className={`chip${f === filter ? " s" : ""}`}
              aria-pressed={f === filter}
              onClick={() => (haptic(), setFilter(f))}
            >
              {b[f]}
            </button>
          ))}
        </div>
      )}
      {notice && <Notice text={notice} error />}
      {filter === "all" && <MyGroups nav={nav} />}
      {shown.length === 0 ? (
        <p className="empty">{all.length === 0 ? w.noOrders : b.noneHere}</p>
      ) : (
        <div className="g">
          {shown.map((o) => {
            const code = o.shop.code;
            const open = () => nav.go({ name: "order", code, id: o.publicId });
            const problem = o.problem !== null || (o.canTell && o.status === "delivered");
            const ask = inFilter.onTheWay(o) ? o.askAbout : null;
            return (
              <div className="or pic acts" key={`${code}/${o.publicId}`}>
                <button className="row-main" onClick={open}>
                  <ItemThumb src={o.firstPhoto} type={o.shop.type} />
                  <div className="m">
                    <b>{o.firstItem ?? w.orderShort(o.number)}</b>
                    <div className="v">
                      {[o.moreItems > 0 && w.moreItems(o.moreItems), o.shop.name, when(o.createdAt)]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                    <div className="ft">
                      <span>{etb(o.totalSantim)}</span>
                      <span className={`cp ${orderChip(o.status)}`}>{w.status[o.status]}</span>
                    </div>
                  </div>
                  <Chev />
                </button>
                {(o.canOrderAgain || o.canReview || problem || ask) && (
                  <div className="minis">
                    {o.canOrderAgain && (
                      <button className="mini" disabled={busy === o.publicId} onClick={() => void again(o)}>
                        <Icon name="again" size={15} stroke={2.2} />
                        {b.again}
                      </button>
                    )}
                    {o.canReview && (
                      <button
                        className="mini grey"
                        onClick={() => nav.go({ name: "rate", code, id: o.publicId })}
                      >
                        {b.review}
                      </button>
                    )}
                    {problem && (
                      <button
                        className="mini grey"
                        onClick={() => nav.go({ name: "problem", code, id: o.publicId })}
                      >
                        {o.problem ? b.seeProblem : b.problem}
                      </button>
                    )}
                    {ask && (
                      <button
                        className="mini grey"
                        onClick={() =>
                          nav.go({
                            name: "marketAsk",
                            about: {
                              kind: "item",
                              id: ask,
                              shop: code,
                              name: o.firstItem ?? "",
                              photo: o.firstPhoto,
                              who: o.shop.name,
                            },
                          })
                        }
                      >
                        {b.ask}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

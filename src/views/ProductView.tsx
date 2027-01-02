import { useState } from "react";
import type { Nav } from "../App";
import { Heart } from "../components/Heart";
import { Icon, ProductArt } from "../components/Icon";
import { api, type Me, type Product, type ShopPage } from "../lib/api";
import type { CartItem } from "../lib/cart";
import { t } from "../lib/i18n";
import { amount, etb } from "../lib/money";
import { SaleTag } from "../components/Price";
import { shareCard } from "../lib/share";
import { haptic } from "../lib/telegram";
import { Failed, Loading, PageTitle, Toast } from "./common";
import { useLoad, when } from "../lib/load";
import { stepAt, stepsAt } from "../lib/deals";
import { tds } from "../lib/i18n-deals";
import { EarnSheet } from "./EarnViews";
import { QtyStepper, StepTable } from "./WholesaleViews";
import { Row } from "./MoneyParts";
import { swatches } from "../lib/swatch";
import { SimilarRow } from "./MarketViews";
import { priceWithUnit } from "../lib/requests";
import { AskBar } from "./RequestViews";
import { fieldLabel } from "../lib/kinds";
import { ta } from "../lib/i18n-auctions";
import { useExtras } from "../lib/extras";
import { TogetherPart } from "./GroupViews";
import type { ItemTalk } from "../lib/sell";
import { ItemReviewsPart, ItemStars } from "./ItemReviewViews";
import { ItemQuestions } from "./QuestionViews";

interface Props {
  code: string;
  id: string;
  page: ShopPage | undefined;
  loadShop: (code: string) => Promise<ShopPage>;
  nav: Nav;
  cartCount: number;
  me: Me;
  setMe: (me: Me) => void;
  /** `max`: this item's own most in one order (wholesale), when it isn't the shop's. */
  /** False when the cart is full. */
  onAdd: (item: CartItem, max?: number) => boolean;
  /** Opened from the marketplace: similar items show even if this shop's plan hides other shops. */
  fromMarket?: boolean;
  /** The words that found it: only counted, for "What people search for". */
  found?: string;
  /** Opens "Report this item" (with the item's name). Left out for the shop's own team. */
  onReport?: (name: string) => void;
}

const FACT_LABELS: Record<string, string> = {
  brand: "Brand",
  model: "Model",
  condition: "Condition",
  sim: "SIM",
  warranty: "Warranty",
  battery: "Battery",
  material: "Material",
  fit: "Fit",
  for: "For",
  care: "Care",
  sizeGuide: "Size guide",
};

/** Product page (picture 1, screens 2 and 3): photos, options, facts, Add to cart. */
export function ProductView({
  code,
  id,
  page,
  loadShop,
  nav,
  cartCount,
  me,
  setMe,
  onAdd,
  fromMarket = false,
  found,
  onReport,
}: Props) {
  const w = t();
  const shopData = useLoad(() => (page ? Promise.resolve(page) : loadShop(code)), [code]);
  const product = useLoad(
    () => api<Product>(`/shops/${code}/products/${id}${found ? `?found=${encodeURIComponent(found)}` : ""}`),
    [code, id],
  );
  const extras = useExtras(code, id).data;
  // Its reviews and questions come on their own: the item never waits for them.
  const talk = useLoad(() => api<ItemTalk>(`/shops/${code}/products/${id}/talk`), [code, id]).data;
  const [picked, setPicked] = useState<string[]>([]);
  const [toast, setToast] = useState("");
  const [photo, setPhoto] = useState(0);
  const [typedQty, setQty] = useState(1);
  const [earning, setEarning] = useState(false);

  const p = product.data;
  const shop = (page ?? shopData.data)?.shop;

  if (product.error) return <Failed text={product.error} retry={product.reload} />;
  if (!shop && shopData.error) return <Failed text={shopData.error} retry={shopData.reload} />;
  if (!p || !shop)
    return (
      <div className="app plain">
        <Loading />
      </div>
    );

  // Until the buyer picks, show the first variant that is in stock.
  const base = p.variants.find((v) => v.inStock) ?? p.variants[0]!;
  const current = (i: number) => picked[i] || base.options[i]!;
  const matching = (opts: string[]) => p.variants.find((v) => v.options.every((o, i) => o === opts[i]));
  const chosen = matching(p.optionNames.map((_, i) => current(i)));
  const values = (i: number) => [...new Set(p.variants.map((v) => v.options[i]!))];
  // A value is crossed out when no variant with it (and the other current picks) is in stock.
  const possible = (i: number, value: string) =>
    p.variants.some(
      (v) => v.inStock && v.options[i] === value && v.options.every((o, j) => j === i || o === current(j)),
    );

  const pick = (i: number, value: string) => {
    haptic();
    const next = p.optionNames.map((_, j) => (j === i ? value : current(j)));
    if (matching(next)) return setPicked(next);
    // That combination doesn't exist: jump to a variant with this value, in stock if possible.
    const other =
      p.variants.find((v) => v.options[i] === value && v.inStock) ??
      p.variants.find((v) => v.options[i] === value);
    setPicked(other ? [...other.options] : next);
  };

  // The kind's fields, in its order and words (kinds.png); before the kinds load, the facts as
  // they are, known ones first.
  const kind = shop.kind;
  const order = kind ? kind.fields.map((f) => f.key) : Object.keys(FACT_LABELS);
  const rank = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length);
  const facts = Object.entries(p.facts)
    .filter(([k, v]) => v && (!kind || order.includes(k)))
    .sort(([a], [b]) => rank(a) - rank(b));
  const factLabel = (k: string) => {
    const f = kind?.fields.find((x) => x.key === k);
    return f ? fieldLabel(f) : (FACT_LABELS[k] ?? k);
  };
  const ask = kind?.mode === "ask";
  const closed = shop.status !== "open";
  const shown = chosen ?? base;
  const photos = p.photos.length ? p.photos : [null];
  const d = tds();
  // Wholesale: what one costs at the amount chosen, by the server's own rule (the cheapest wins).
  const normal = shown.normalSantim ?? shown.priceSantim;
  const all = ask ? null : (p.wholesale ?? null);
  // Only the steps this version can have at its price now.
  const steps = all ? stepsAt(all.steps, normal) : [];
  const bulk = all && (steps.length > 0 || all.only) ? { ...all, steps } : null;
  const least = all?.only ? all.steps[0]!.qty : 1;
  const qty = bulk ? Math.max(least, typedQty) : 1;
  const unit = Math.min(shown.priceSantim, normal - (bulk ? (stepAt(bulk.steps, qty)?.offSantim ?? 0) : 0));
  // Buying together costs less than buying alone now, or it isn't offered (a deal can be cheaper).
  const together = extras?.together?.offer;
  const offer = together && normal - together.offSantim < shown.priceSantim ? together : null;
  // What one costs at the smallest amount that can be bought.
  const from = all?.only
    ? Math.min(shown.priceSantim, normal - (stepAt(steps, least)?.offSantim ?? 0))
    : shown.priceSantim;
  // What someone who shares this earns on one piece. Never offered to the shop's own people.
  const earn =
    p.earnPercent && !me.shops.some((s) => s.code === code) ? Math.floor((from * p.earnPercent) / 100) : 0;

  // How a choice is shown (picture 1): colour dots, size tiles, one segmented control for a
  // few short choices (storage), or words that wrap for anything else.
  const look = (name: string, vals: string[]) => {
    if (/colou?r/i.test(name) && swatches(vals)) return "dots";
    if (/size/i.test(name) && vals.length <= 6 && vals.every((v) => v.length <= 4)) return "sizes";
    if (vals.length >= 2 && vals.length <= 4 && vals.every((v) => v.length <= 10)) return "seg";
    return "words";
  };

  return (
    <div className="app plain">
      <div className="photos-wrap">
        <div
          className="photos"
          onScroll={(e) => {
            const el = e.currentTarget;
            setPhoto(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
          }}
        >
          {photos.map((src, i) => (
            <div key={i} className="hero" style={{ width: "100%" }}>
              <ProductArt src={src} type={shop.type} size={120} />
            </div>
          ))}
        </div>
        <Heart code={code} id={id} className="sharebtn over heartbtn" onFail={setToast} />
        {p.link && (
          <button
            className="sharebtn over"
            aria-label={w.share}
            onClick={() =>
              void shareCard(
                { kind: "product", code: shop.code, productId: p.publicId },
                p.link!,
                w.shareItemSay(p.name, etb(shown.priceSantim), shop.name),
              )
            }
          >
            <Icon name="share" size={19} />
          </button>
        )}
      </div>
      {photos.length > 1 && (
        <div className="dots" aria-hidden>
          {photos.map((_, i) => (
            <i key={i} className={i === photo ? "s" : ""} />
          ))}
        </div>
      )}
      {shop && <PageTitle text={shop.name} />}
      <div className="dt">
        <h1>{p.name}</h1>
        {/* With steps, the price for each amount stands in the table below. */}
        <div className="pr" hidden={bulk !== null && shown.wasPriceSantim == null}>
          {priceWithUnit(shown.priceSantim, p.priceUnit)}
          {shown.wasPriceSantim != null && shown.wasPriceSantim > shown.priceSantim && (
            <>
              <s className="was" aria-label={w.wasPriceSay(amount(shown.wasPriceSantim))}>
                {amount(shown.wasPriceSantim)}
              </s>
              <SaleTag
                inline
                pct={Math.floor(((shown.wasPriceSantim - shown.priceSantim) * 100) / shown.wasPriceSantim)}
              />
            </>
          )}
        </div>
        <ItemStars talk={talk} />
        {ask ? null : chosen?.inStock ? (
          <span className="cap2 ok">{chosen.left ? w.inStockLeft(chosen.left) : w.inStock}</span>
        ) : (
          <span className="cap2 no">{w.soldOut}</span>
        )}
        {p.facts.condition && <span className="cap2 ac">{p.facts.condition}</span>}
        {p.dealEndsAt && <div className="deal-until">{d.dealUntil(when(p.dealEndsAt))}</div>}
      </div>

      {p.optionNames.map((name, i) => {
        const vals = values(i);
        const kind = look(name, vals);
        const cls = (value: string, s = " s") =>
          `${current(i) === value ? s : ""}${possible(i, value) ? "" : " x"}`.trim();
        return (
          <div key={name}>
            <div className="lbl">
              {name}
              {kind === "dots" && <b>{current(i)}</b>}
            </div>
            {kind === "dots" ? (
              <div className="sw">
                {vals.map((value, k) => (
                  <button
                    key={value}
                    className={cls(value)}
                    style={{ background: swatches(vals)![k] }}
                    aria-label={value}
                    aria-pressed={current(i) === value}
                    onClick={() => pick(i, value)}
                  />
                ))}
              </div>
            ) : kind === "sizes" ? (
              <div className="sizes">
                {vals.map((value) => (
                  <button key={value} className={cls(value)} onClick={() => pick(i, value)}>
                    {value}
                  </button>
                ))}
              </div>
            ) : kind === "seg" ? (
              <div className="seg optseg">
                {vals.map((value) => (
                  <button
                    key={value}
                    className={cls(value)}
                    style={possible(i, value) ? undefined : { opacity: 0.4 }}
                    onClick={() => pick(i, value)}
                  >
                    {value}
                  </button>
                ))}
              </div>
            ) : (
              <div className="opts">
                {vals.map((value) => (
                  <button key={value} className={`opt ${cls(value)}`} onClick={() => pick(i, value)}>
                    {value}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}

      {extras && !closed && <TogetherPart extras={extras} code={code} id={id} variant={shown} nav={nav} />}
      {bulk && (
        <>
          <StepTable
            steps={bulk.steps}
            only={bulk.only}
            base={normal}
            now={shown.priceSantim}
            qty={qty}
            onQty={setQty}
          />
          <div className="howmany">
            <b>{d.howMany}</b>
            <QtyStepper qty={qty} min={least} max={bulk.maxQty} onQty={setQty} />
          </div>
          <div className="bulksum">
            <span>
              {qty} × {etb(unit)}
            </span>
            <b>{etb(unit * qty)}</b>
          </div>
          {(unit < normal || (bulk.together && p.variants.length > 1)) && (
            <p className="bulksave">
              {unit < normal && <b>{d.youSave(etb((normal - unit) * qty))}</b>}{" "}
              {bulk.together && p.variants.length > 1 && d.canMix}
            </p>
          )}
        </>
      )}

      {earn > 0 && (
        <div className="g">
          <Row
            icon="share"
            colour="#34c759"
            label={d.shareEarn}
            sub={`${d.earn(etb(earn))} ${d.earnEach}`}
            onClick={() => setEarning(true)}
          />
        </div>
      )}

      {facts.length > 0 && (
        <div className="g nt">
          {facts.map(([k, v]) => (
            <div className="it kv" key={k}>
              <span>{factLabel(k)}</span>
              <em>{v}</em>
            </div>
          ))}
        </div>
      )}

      {p.description && <p className="desc">{p.description}</p>}

      {talk && (
        <>
          {/* Cars, rentals and houses already have their own way to ask, at the bottom. */}
          <ItemQuestions
            talk={talk}
            about={
              onReport && !ask
                ? {
                    kind: "item",
                    id: p.publicId,
                    shop: shop.code,
                    name: p.name,
                    photo: p.photos[0] ?? null,
                    who: shop.name,
                  }
                : undefined
            }
            nav={nav}
          />
          <ItemReviewsPart
            talk={talk}
            shopName={shop.name}
            onAll={() => nav.go({ name: "itemReviews", code, id })}
          />
        </>
      )}

      <SimilarRow code={code} id={id} fromMarket={fromMarket} nav={nav} />

      {onReport && (
        <p className="lead" style={{ textAlign: "center" }}>
          <button className="linkb grey" onClick={() => onReport(p.name)}>
            {w.reportItem}
          </button>
        </p>
      )}

      {ask && kind ? (
        <AskBar shop={shop} kind={kind} onAsk={() => nav.go({ name: "request", code, id })} />
      ) : (
        <div className="bar">
          {(!offer || cartCount > 0) && (
            <button
              className="circ"
              aria-label={w.cart}
              onClick={() => nav.go(fromMarket ? { name: "marketCart" } : { name: "cart", code })}
              style={{ position: "relative" }}
            >
              <Icon name="bag" size={22} />
              {cartCount > 0 && (
                <i className="badge" style={{ left: "60%" }}>
                  {cartCount}
                </i>
              )}
            </button>
          )}
          <button
            className={`pill ${offer ? "grey" : "blue"}`}
            disabled={!chosen?.inStock || closed}
            onClick={() => {
              if (!chosen) return;
              haptic("medium");
              const fits = onAdd(
                {
                  variantId: chosen.id,
                  qty,
                  priceSantim: chosen.priceSantim,
                  productName: p.name,
                  productPublicId: p.publicId,
                  options: chosen.options,
                },
                bulk?.maxQty,
              );
              setToast(!fits ? w.cartFull : qty > 1 ? d.addedN(qty) : w.added);
            }}
          >
            {!chosen?.inStock
              ? w.soldOut
              : offer
                ? ta().aloneBtn(amount(unit * qty))
                : qty > 1
                  ? d.addN(qty)
                  : w.addToCart}
          </button>
          {offer && (
            <button
              className="pill blue"
              disabled={!chosen?.inStock || closed}
              onClick={() => {
                haptic("medium");
                nav.go({ name: "groupJoin", code, id, variantId: chosen!.id });
              }}
            >
              {ta().startGroup(amount(normal - offer.offSantim))}
            </button>
          )}
        </div>
      )}
      {earning && (
        <EarnSheet
          code={shop.code}
          shopName={shop.name}
          item={{ publicId: p.publicId, name: p.name, priceSantim: from }}
          earnSantim={earn}
          me={me}
          setMe={setMe}
          onClose={() => setEarning(false)}
        />
      )}
      {toast && <Toast text={toast} onDone={() => setToast("")} />}
    </div>
  );
}

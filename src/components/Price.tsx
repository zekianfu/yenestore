import { t } from "../lib/i18n";
import { tds } from "../lib/i18n-deals";
import { amount, etb } from "../lib/money";

/** What a card needs to show a price and a discount. */
export interface Priced {
  priceFrom: number;
  priceTo: number;
  /** The cheapest version's price before its discount, in santim. */
  wasFrom?: number | null;
  /** The biggest discount among the versions, in whole percent. */
  salePct?: number | null;
  /** Rentals: the price is a day's or a month's. */
  priceUnit?: "item" | "day" | "month";
  /** Sold from this many pieces only; the price is the one for that many. */
  atLeast?: number | null;
}

/** The red "−15%" label on a card's picture. Nothing when there is no discount. */
export function SaleTag({ pct, inline }: { pct?: number | null; inline?: boolean }) {
  if (!pct || pct < 1) return null;
  return <span className={`sale${inline ? " inl" : ""}`}>{t().saleOff(pct)}</span>;
}

/** A card's price line: "From ETB 62,000" and, when discounted, the old price crossed out. */
export function CardPrice({ p, className = "pr" }: { p: Priced; className?: string }) {
  const w = t();
  const line = (
    <div className={`${className} cardpr`}>
      <span className="now">
        {p.priceTo > p.priceFrom ? `${w.from} ` : ""}
        {etb(p.priceFrom)}
        {p.priceUnit === "day" ? w.unitDay : p.priceUnit === "month" ? w.unitMonth : ""}
      </span>
      {p.wasFrom != null && p.wasFrom > p.priceFrom && (
        <s className="was" aria-label={w.wasPriceSay(amount(p.wasFrom))}>
          {amount(p.wasFrom)}
        </s>
      )}
    </div>
  );
  return p.atLeast ? (
    <>
      {line}
      <div className="cm">{tds().fromPieces(p.atLeast)}</div>
    </>
  ) : (
    line
  );
}

/** The price at the right of a list row, with the old price crossed out under it. */
export function RowPrice({ p }: { p: Priced }) {
  const w = t();
  const sale = p.wasFrom != null && p.wasFrom > p.priceFrom;
  return (
    <div className="pr plain rowpr">
      {etb(p.priceFrom)}
      {sale && (
        <s className="was" aria-label={w.wasPriceSay(amount(p.wasFrom!))}>
          {amount(p.wasFrom!)}
        </s>
      )}
      {p.atLeast && <small className="sub">{tds().fromPieces(p.atLeast)}</small>}
    </div>
  );
}

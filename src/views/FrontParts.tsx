import { Icon, ProductArt } from "../components/Icon";
import { CardPrice, SaleTag } from "../components/Price";
import type { ProductCard } from "../lib/api";
import { t } from "../lib/i18n";
import { tp } from "../lib/i18n-page";
import type { Opens, ShownPart } from "../lib/shop-page";

/** One product card: picture, name, grey line ("256 GB · New"), price in the shop's colour. */
export function Card({ p, type, onOpen }: { p: ProductCard; type: string; onOpen: () => void }) {
  const w = t();
  return (
    <button className="card" onClick={onOpen}>
      <div className="ph">
        <ProductArt src={p.photo} type={type} />
        {p.inStock ? <SaleTag pct={p.salePct} /> : <span className="cap2 no soldout">{w.soldOut}</span>}
      </div>
      <div className="ct">{p.name}</div>
      {p.meta && <div className="cm">{p.meta}</div>}
      <CardPrice p={p} />
    </button>
  );
}

/** The shop's big picture with its words; without a photo, on the shop's own colour. */
export function Banner({
  photo,
  title,
  sub,
  onClick,
}: {
  photo: string | null;
  title: string;
  sub: string;
  onClick?: () => void;
}) {
  const inside = (
    <>
      {photo && <img src={photo} alt="" />}
      {(title || sub) && (
        <span>
          {title && <b>{title}</b>}
          {sub && <small>{sub}</small>}
        </span>
      )}
    </>
  );
  const cls = `front-ban${photo ? "" : " flat"}`;
  return onClick ? (
    <button className={cls} onClick={onClick}>
      {inside}
    </button>
  ) : (
    <div className={cls}>{inside}</div>
  );
}

/** The line across the very top of the page. */
export function TopLine({ parts }: { parts: ShownPart[] }) {
  const line = parts.find((p) => p.kind === "line");
  return line?.kind === "line" ? <p className="front-line">{line.text}</p> : null;
}

/** The owner's own front page, in the owner's order (the top line is drawn above the header). */
export function FrontParts({
  parts,
  type,
  onProduct,
  onPart,
  onOpens,
}: {
  parts: ShownPart[];
  type: string;
  onProduct: (id: string) => void;
  onPart: (id: string) => void;
  onOpens: (to: NonNullable<Opens>) => void;
}) {
  const p = tp();
  return (
    <>
      {parts.map((x) => {
        if (x.kind === "line") return null;
        if (x.kind === "banner")
          return (
            <Banner
              key={x.id}
              photo={x.photo}
              title={x.title}
              sub={x.sub}
              onClick={x.opens ? () => onOpens(x.opens!) : undefined}
            />
          );
        if (x.kind === "faq")
          return (
            <section key={x.id} className="front-part">
              <h2>{p.questions}</h2>
              <div className="g front-faq">
                {x.items.map((i, n) => (
                  <details key={n}>
                    <summary>
                      <span>{i.q}</span>
                      <Icon name="chev" size={18} />
                    </summary>
                    <p>{i.a}</p>
                  </details>
                ))}
              </div>
            </section>
          );
        if (x.kind === "about")
          return (
            <section key={x.id} className="front-part">
              <h2>{p.partName.about}</h2>
              {x.photo && <img className="front-about" src={x.photo} alt="" />}
              {x.text && <p className="front-words">{x.text}</p>}
            </section>
          );
        const title = x.kind === "new" ? p.newArrivals : x.kind === "best" ? p.bestSellers : x.title;
        return (
          <section key={x.id} className="front-part">
            <div className="front-h">
              <h2>{title || p.partName.collection}</h2>
              {x.more && (
                <button className="lnk" onClick={() => onPart(x.id)}>
                  {p.seeAll}
                </button>
              )}
            </div>
            <div className="grid">
              {x.items.map((i) => (
                <Card key={i.publicId} p={i} type={type} onOpen={() => onProduct(i.publicId)} />
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

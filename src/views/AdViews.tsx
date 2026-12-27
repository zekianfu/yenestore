import { useEffect, useRef, useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import {
  api,
  ApiError,
  type AdBanner,
  type AdDetail,
  type AdLength,
  type AdminAdList,
  type AdPlace,
  type AdSettings,
  type AdTimeChange,
  type ManageProductRow,
  type Me,
  type PayMethod,
  type ShopAd,
  type ShopAdsPage,
} from "../lib/api";
import {
  AD_UNITS,
  addisIso,
  addisParts,
  type AdUnit,
  MAX_AD_MINUTES,
  MIN_AD_MINUTES,
  START_GRACE_MS,
  nextHour,
  splitLength,
  tapAd,
  timeLeft,
  UNIT_MINUTES,
} from "../lib/ads";
import { dateLocale, t } from "../lib/i18n";
import { letters, referenceOk } from "../lib/letters";
import { useLeaveGuard } from "../lib/leave-guard";
import { useLoad, when } from "../lib/load";
import { useNow } from "../lib/now";
import { useRemembered } from "../lib/remember";
import { etb } from "../lib/money";
import { uploadAdPicture, uploadAdReceipt, uploadHouseBanner } from "../lib/photo";
import { haptic, hapticNotify, openTelegram } from "../lib/telegram";
import { ShopTile } from "./AdminShopViews";
import { PayForm, Toggle } from "./BillingViews";
import { Center, Chev, Failed, Fab, Loading, NeedLetters, Notice, PageTitle } from "./common";

/**
 * Ads, as design-renders-2026-12-25/ads.png shows them: the home banner (A1), the "Ad" label on
 * paid cards (A1, A2), the owner's Promote (A3) and My ads (A4), and the staff Ads page (A5) and
 * one ad (A6). Ads only ever show on Yene Store pages, never inside a shop.
 */

const PLACES: AdPlace[] = ["banner", "search", "listing"];
const PLACE_COLOUR: Record<AdPlace, string> = { banner: "#2a78c0", search: "#ff9500", listing: "#34c759" };
const errorText = (err: unknown) =>
  err instanceof ApiError || err instanceof Error ? err.message : String(err);
const day = (iso: string) =>
  new Date(iso).toLocaleDateString(dateLocale(), {
    timeZone: "Africa/Addis_Ababa",
    day: "numeric",
    month: "short",
  });
const leftText = (end: string) => {
  const l = timeLeft(end);
  return t().adTimeLeft(l.d, l.h, l.m);
};
/** One change to an ad's time (T2, T6): when, who, what, and the reason given. */
function changeLine(c: AdTimeChange, who: string) {
  const w = t();
  const what = w.adChangeWhat(c.kind, c.minutes ? w.adLength(c.minutes) : "", when(c.after));
  return w.adChangeLine(day(c.at), who, what, c.note);
}

/** The small grey "Ad" label after a paid item's name. */
export function AdTag() {
  return <span className="adtag">{t().adWord}</span>;
}

// ── A1: banners on the Yene Store home ───────────────────────

/** How long each banner shows before the next slides in, and how long a touch pauses that (T5). */
export interface BannerTiming {
  everySeconds: number;
  holdSeconds: number;
}

export function AdBanners({
  banners,
  timing,
  nav,
}: {
  banners: AdBanner[];
  timing?: BannerTiming;
  nav: Nav;
}) {
  const w = t();
  const everyMs = (timing?.everySeconds ?? 4) * 1000;
  const holdMs = (timing?.holdSeconds ?? 8) * 1000;
  const strip = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const shown = banners.filter((b) => b.pictureUrl);
  // The banners slide on by themselves every few seconds; a finger on them pauses it for a while.
  const heldUntil = useRef(0);
  const count = shown.length;
  useEffect(() => {
    if (count < 2) return;
    const id = window.setInterval(() => {
      const el = strip.current;
      if (!el || Date.now() < heldUntil.current || document.hidden) return;
      const next = (Math.round(el.scrollLeft / Math.max(1, el.clientWidth)) + 1) % count;
      el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
    }, everyMs);
    return () => window.clearInterval(id);
  }, [count, everyMs]);
  if (shown.length === 0) return null;
  const open = (b: AdBanner) => {
    haptic();
    tapAd(b.adId);
    if (b.shopCode && b.productId)
      nav.go({ name: "product", code: b.shopCode, id: b.productId, from: "market" });
    else if (b.shopCode) nav.go({ name: "shop", code: b.shopCode });
    else if (b.linkUrl) openTelegram(b.linkUrl);
  };
  return (
    <div className="adban">
      <div
        className="adban-strip"
        ref={strip}
        onPointerDown={() => (heldUntil.current = Date.now() + holdMs)}
        onTouchStart={() => (heldUntil.current = Date.now() + holdMs)}
        onScroll={(e) => {
          const el = e.currentTarget;
          setAt(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
        }}
      >
        {shown.map((b) => (
          <button key={b.adId} className="adban-one" onClick={() => open(b)}>
            <img src={b.pictureUrl!} alt="" />
            <span className="adban-by">{w.adBy(b.by)}</span>
          </button>
        ))}
      </div>
      {shown.length > 1 && (
        <div className="adban-dots">
          {shown.map((b, i) => (
            <i key={b.adId} className={i === at ? "s" : ""} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── A4: the owner's My ads ───────────────────────────────────

function adLabel(a: { place: AdPlace; product: { name: string | null } | null; words: string[] | null }) {
  const w = t();
  const what = a.place === "search" ? (a.words ?? []).join(", ") : (a.product?.name ?? w.adWholeShop);
  return `${w.adPlace[a.place]} · ${what}`;
}

function PlaceTile({ place, grey }: { place: AdPlace; grey?: boolean }) {
  return (
    <div className="tile" style={{ background: grey ? "#8e8e93" : PLACE_COLOUR[place] }}>
      <Icon name={place === "search" ? "search" : "megaphone"} size={17} />
    </div>
  );
}

export function ManageAdsView({ code, me, nav }: { code: string; me: Me; nav: Nav }) {
  const w = t();
  const page = useLoad(() => api<ShopAdsPage>(`/manage/${code}/ads`), [code]);
  const isOwner = me.shops.find((s) => s.code === code)?.role === "owner";
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const p = page.data;
  if (!p) return <Loading />;
  const offered = PLACES.some((x) => p.lengths[x].length > 0);
  const canPromote = isOwner && p.on && p.marketplace && p.shopOpen && offered && p.methods.length > 0;
  const running = p.ads.filter((a) => a.state === "running");
  const scheduled = p.ads.filter((a) => a.state === "scheduled");
  const waiting = p.ads.filter((a) => a.state === "waiting");
  const ended = p.ads.filter((a) => a.state === "ended" || a.state === "rejected" || a.state === "stopped");
  const again = (a: ShopAd) =>
    nav.go({
      name: "managePromote",
      code,
      again: {
        place: a.place,
        productId: a.product?.publicId ?? null,
        words: a.words ?? [],
        pictureKey: a.pictureKey,
      },
    });
  // The latest change Yene Store made to the ad's time, with its reason (T2).
  const lastChange = (a: ShopAd) =>
    a.changes[0] ? <p className="gl ad-change">{changeLine(a.changes[0], w.yeneStore)}</p> : null;

  return (
    <div className="app">
      <PageTitle text={w.myAds} />
      {!p.on || !p.marketplace ? (
        <Notice text={w.adsPausedNote} />
      ) : !offered ? (
        <Notice text={w.adsNotOffered} />
      ) : p.methods.length === 0 ? (
        <Notice text={w.adsNoPayTo} />
      ) : !p.shopOpen ? (
        <Notice text={w.adsShopNotOpen} />
      ) : !isOwner ? (
        <Notice text={w.adsOwnerOnly} />
      ) : null}
      {p.ads.length === 0 && <p className="empty">{w.noAdsYet}</p>}
      {running.length > 0 && (
        <>
          <div className="gl">{w.runningWord}</div>
          {running.map((a) => (
            <div key={a.id}>
              <div className="g">
                <div className="it tall">
                  <PlaceTile place={a.place} />
                  <span>
                    {adLabel(a)}
                    {a.endsAt && (
                      <small className="sub">{w.adEndsLeft(when(a.endsAt), leftText(a.endsAt))}</small>
                    )}
                  </span>
                </div>
              </div>
              {lastChange(a)}
              <div className="stats ad-stats">
                <div>
                  <b>{a.seen.toLocaleString("en-US")}</b>
                  <small>{w.sawIt}</small>
                </div>
                <div>
                  <b>{a.tapped.toLocaleString("en-US")}</b>
                  <small>{w.tappedWord}</small>
                </div>
                <div>
                  <b>{a.ordered.toLocaleString("en-US")}</b>
                  <small>{w.orderedWord}</small>
                </div>
              </div>
            </div>
          ))}
        </>
      )}
      {scheduled.length > 0 && (
        <>
          <div className="gl">{w.scheduledWord}</div>
          {scheduled.map((a) => (
            <div key={a.id}>
              <div className="g">
                <div className="it tall">
                  <PlaceTile place={a.place} />
                  <span>
                    {adLabel(a)}
                    {a.startsAt && a.endsAt && (
                      <small className="sub">{w.fromTo(when(a.startsAt), when(a.endsAt))}</small>
                    )}
                  </span>
                </div>
              </div>
              {lastChange(a)}
            </div>
          ))}
        </>
      )}
      {waiting.length > 0 && (
        <>
          <div className="gl">{w.waitingWord}</div>
          <div className="g">
            {waiting.map((a) => (
              <div key={a.id} className="it tall">
                <PlaceTile place={a.place} />
                <span>
                  {adLabel(a)} · {w.adLength(a.minutes)}
                  <small className="sub">{w.waitingStarts(a.wantStartAt ? when(a.wantStartAt) : null)}</small>
                </span>
                <em>{etb(a.priceSantim)}</em>
              </div>
            ))}
          </div>
        </>
      )}
      {ended.length > 0 && (
        <>
          <div className="gl">{w.endedWord}</div>
          <div className="g">
            {ended.map((a) => (
              <div key={a.id} className="it tall">
                <PlaceTile place={a.place} grey />
                <span>
                  {adLabel(a)}
                  <small className="sub">
                    {a.state === "rejected"
                      ? w.notApproved(a.note ?? "")
                      : a.state === "stopped"
                        ? w.stoppedWhy(a.note ?? "")
                        : w.adEndedOn(day(a.endsAt ?? a.createdAt), a.seen, a.ordered)}
                  </small>
                </span>
                {canPromote && p.lengths[a.place].length > 0 && (
                  <button className="lnk" onClick={() => again(a)}>
                    {w.againWord}
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}
      {canPromote && <Fab label={w.promote} onClick={() => nav.go({ name: "managePromote", code })} />}
    </div>
  );
}

// ── A3: the owner's Promote ──────────────────────────────────

export interface PromoteStart {
  place: AdPlace;
  productId: string | null;
  words: string[];
  pictureKey: string | null;
}

export function PromoteView({ code, nav, again }: { code: string; nav: Nav; again?: PromoteStart }) {
  const w = t();
  const page = useLoad(() => api<ShopAdsPage>(`/manage/${code}/ads`), [code]);
  const now = useNow();
  const [whole, setWhole] = useState(!again?.productId);
  const [product, setProduct] = useState<{ publicId: string; name: string } | null>(
    again?.productId ? { publicId: again.productId, name: "" } : null,
  );
  const [picking, setPicking] = useState(false);
  const [place, setPlace] = useState<AdPlace | null>(again?.place ?? null);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [startMode, setStartMode] = useState<"asap" | "at">("asap");
  const [firstStart] = useState(() => addisParts(nextHour()));
  const [startDate, setStartDate] = useState(firstStart.date);
  const [startTime, setStartTime] = useState(firstStart.time);
  const [words, setWords] = useState((again?.words ?? []).join(", "));
  const [picture, setPicture] = useState<{ key: string; preview: string | null } | null>(
    again?.pictureKey ? { key: again.pictureKey, preview: null } : null,
  );
  const [paying, setPaying] = useState(false);
  const [method, setMethod] = useState<PayMethod | null>(null);
  const [reference, setReference] = useState("");
  const [receipt, setReceipt] = useState<{ key: string; preview: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  // "Again" knows the product's id only: fill in its name from the list.
  const products = useLoad(
    () =>
      picking || (product && !product.name)
        ? api<{ products: ManageProductRow[] }>(`/manage/${code}/products?status=active`)
        : Promise.resolve(null),
    [code, picking, Boolean(product && !product.name)],
  );
  // A product that is no longer for sale has no name here; the server refuses it on sending.
  const productName =
    product?.name || products.data?.products.find((x) => x.publicId === product?.publicId)?.name || "";

  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const p = page.data;
  if (!p) return <Loading />;
  if (sent)
    return (
      <Center
        ring={{ icon: "clock", tone: "grey" }}
        title={w.adSentTitle}
        text={w.adSentNote}
        action={{ label: w.done, onClick: () => nav.back() }}
      />
    );
  const offered = PLACES.filter((x) => p.lengths[x].length > 0);
  if (!p.on || !p.marketplace || offered.length === 0 || p.methods.length === 0 || !p.shopOpen)
    return (
      <Center
        ring={{ icon: "alert", tone: "grey" }}
        title={w.promote}
        text={
          !p.on || !p.marketplace
            ? w.adsPausedNote
            : offered.length === 0
              ? w.adsNotOffered
              : p.methods.length === 0
                ? w.adsNoPayTo
                : w.adsShopNotOpen
        }
      />
    );

  if (picking)
    return (
      <div className="app">
        <PageTitle text={w.oneProduct} />
        {products.error ? (
          <Failed text={products.error} retry={products.reload} />
        ) : !products.data ? (
          <Loading />
        ) : (
          <div className="g">
            {products.data.products.map((x) => (
              <button
                key={x.publicId}
                className="it"
                onClick={() => {
                  haptic();
                  setProduct({ publicId: x.publicId, name: x.name });
                  setPicking(false);
                }}
              >
                <span>{x.name}</span>
                {product?.publicId === x.publicId && <Icon name="check" size={18} stroke={2.4} />}
              </button>
            ))}
          </div>
        )}
      </div>
    );

  const chosen = place && offered.includes(place) ? place : null;
  const bannerFull = Boolean(p.bannerFreeFrom);
  // Only a length this place sells now (T1); if Yene Store changed the list meanwhile, none is chosen.
  const length = chosen ? (p.lengths[chosen].find((l) => l.minutes === minutes) ?? null) : null;
  const price = length?.priceSantim ?? 0;
  const startIso = startMode === "at" ? addisIso(startDate, startTime) : null;
  const startProblem =
    startMode !== "at"
      ? null
      : !startIso
        ? w.startPassed
        : Date.parse(startIso) < now - (paying ? START_GRACE_MS : 0)
          ? w.startPassed
          : Date.parse(startIso) > now + p.aheadDays * 86_400_000
            ? w.startTooFar(p.aheadDays)
            : chosen === "banner" && p.bannerFreeFrom && Date.parse(startIso) < Date.parse(p.bannerFreeFrom)
              ? w.bannerChooseLater(when(p.bannerFreeFrom))
              : null;
  const wordList = words
    .split(/[\s,،፣]+/u)
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  const wordsOk =
    wordList.length >= 1 && wordList.length <= 5 && wordList.every((x) => x.length >= 2 && x.length <= 30);
  const setupOk =
    chosen !== null &&
    length !== null &&
    (startMode === "asap" || (startIso !== null && startProblem === null)) &&
    (whole || (product !== null && productName !== "")) &&
    (chosen !== "search" || wordsOk) &&
    (chosen !== "banner" || (picture !== null && (!bannerFull || startMode === "at")));
  const lengthText = length ? w.adLength(length.minutes) : "";
  const startNote = startProblem
    ? null
    : !length
      ? null
      : startIso
        ? w.promoteRunsNote(
            when(startIso),
            when(new Date(Date.parse(startIso) + length.minutes * 60_000).toISOString()),
            lengthText,
          )
        : w.promoteAsapNote(lengthText);

  const pickPicture = async (f: File) => {
    setUploading(true);
    setError(null);
    try {
      setPicture(await uploadAdPicture(code, f));
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setUploading(false);
    }
  };
  const pickReceipt = async (f: File) => {
    setUploading(true);
    setError(null);
    try {
      setReceipt(await uploadAdReceipt(code, f));
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setUploading(false);
    }
  };
  const send = async () => {
    if (!chosen || !length) return;
    setBusy(true);
    setError(null);
    haptic("medium");
    try {
      await api(`/manage/${code}/ads`, {
        body: {
          place: chosen,
          productId: whole ? null : product!.publicId,
          words: chosen === "search" ? wordList : undefined,
          pictureKey: chosen === "banner" ? picture!.key : null,
          minutes: length.minutes,
          startAt: startIso,
          method: method ?? p.methods[0],
          reference: reference.trim(),
          receiptKey: receipt!.key,
          // The price shown here; if it changed meanwhile the server says so instead of charging another.
          amountSantim: price,
        },
      });
      hapticNotify("success");
      setSent(true);
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
      setBusy(false);
      // The price or the lengths changed meanwhile: load the new ones, so the page shows (and sends)
      // them. (the field's words are translated for Amharic, so only its name is checked.)
      if (err instanceof ApiError && err.fields && ("amount" in err.fields || "minutes" in err.fields)) {
        page.reload();
        if ("minutes" in err.fields) {
          setMinutes(null);
          setPaying(false);
        }
      } else if (
        err instanceof ApiError &&
        err.fields &&
        ("startAt" in err.fields || "words" in err.fields)
      ) {
        page.reload();
        setPaying(false);
      }
    }
  };

  if (paying && chosen && length) {
    const ready = referenceOk(reference) && receipt !== null && !uploading && !busy && startProblem === null;
    return (
      <div className="app" style={{ paddingBottom: 130 }}>
        <PageTitle text={w.payForAd} />
        {error && <Notice text={error} error />}
        <PayForm
          amountSantim={price}
          methods={p.methods}
          payTo={p.payTo}
          method={method}
          onMethod={setMethod}
          reference={reference}
          onReference={setReference}
          hasReceipt={receipt !== null}
          preview={receipt?.preview ?? null}
          uploading={uploading}
          onPickReceipt={(f) => void pickReceipt(f)}
        />
        {!busy && (
          <div className="g">
            <button className="it" onClick={() => setPaying(false)}>
              <span className="lnk" style={{ padding: 0 }}>
                {w.changeTheAd}
              </span>
            </button>
          </div>
        )}
        <div className="bar col">
          <button className="pill blue" disabled={!ready} onClick={() => void send()}>
            {busy ? w.loading : w.sendPayment(etb(price))}
          </button>
          {!busy && !uploading && !ready && (
            <p>{startProblem ?? (!referenceOk(reference) ? w.needReference : w.needReceipt)}</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      <PageTitle text={w.promote} />
      {error && <Notice text={error} error />}
      <div className="seg" style={{ margin: "0 16px 14px" }}>
        <button
          className={whole ? "s" : ""}
          onClick={() => {
            haptic();
            setWhole(true);
          }}
        >
          {w.adWholeShop}
        </button>
        <button
          className={!whole ? "s" : ""}
          onClick={() => {
            haptic();
            setWhole(false);
          }}
        >
          {w.oneProduct}
        </button>
      </div>
      {!whole && (
        <div className="g">
          <button className="it kv" onClick={() => setPicking(true)}>
            <span>{w.productWord}</span>
            <em>{productName || w.chooseProduct}</em>
            <Chev />
          </button>
        </div>
      )}
      <div className="gl">{w.whereWord}</div>
      <div className="g">
        {offered.map((x) => {
          const full = x === "banner" && bannerFull;
          const note =
            x === "search" && wordList.length
              ? w.forYourWords(wordList.join(", "))
              : full
                ? w.bannerBookLater(when(p.bannerFreeFrom!))
                : w.adPlaceNote[x];
          return (
            <button
              key={x}
              className="it tall"
              aria-pressed={chosen === x}
              onClick={() => {
                haptic();
                if (x !== place) setMinutes(null);
                setPlace(x);
              }}
            >
              <i className={`radio${chosen === x ? " on" : ""}`} />
              <span>
                {w.adPlace[x]}
                <small className="sub">{note}</small>
              </span>
              <em>{w.fromPrice(etb(Math.min(...p.lengths[x].map((l) => l.priceSantim))))}</em>
            </button>
          );
        })}
      </div>
      {chosen === "search" && (
        <>
          <div className="g">
            <label className="it">
              <label>{w.searchWords}</label>
              <input
                value={words}
                maxLength={160}
                autoCapitalize="none"
                autoCorrect="off"
                placeholder={w.searchWordsHint}
                onChange={(e) => setWords(e.target.value)}
              />
            </label>
          </div>
          <p className="gl" style={{ marginTop: -10 }}>
            {w.searchWordsNote}
          </p>
        </>
      )}
      {chosen && (
        <>
          <div className="gl">{w.howLong}</div>
          <div className="chips wrap">
            {p.lengths[chosen].map((l) => (
              <button
                key={l.minutes}
                className={`chip two${length?.minutes === l.minutes ? " s" : ""}`}
                aria-pressed={length?.minutes === l.minutes}
                onClick={() => {
                  haptic();
                  setMinutes(l.minutes);
                }}
              >
                <span>{w.adLength(l.minutes)}</span>
                <small>{etb(l.priceSantim)}</small>
              </button>
            ))}
          </div>
        </>
      )}
      <div className="gl">{w.startsWord}</div>
      <div className="g">
        {(["asap", "at"] as const).map((m) => (
          <button
            key={m}
            className="it"
            aria-pressed={startMode === m}
            onClick={() => {
              haptic();
              setStartMode(m);
            }}
          >
            <i className={`radio${startMode === m ? " on" : ""}`} />
            <span>{m === "asap" ? w.startAsap : w.startAtTime}</span>
          </button>
        ))}
        {startMode === "at" && (
          <>
            <label className="it">
              <label>{w.dateWord}</label>
              <input
                type="date"
                value={startDate}
                min={addisParts(new Date(now)).date}
                max={addisParts(new Date(now + p.aheadDays * 86_400_000)).date}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </label>
            <label className="it">
              <label>{w.timeWord}</label>
              <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
            </label>
          </>
        )}
      </div>
      {(startProblem || startNote) && (
        <p className="gl" style={{ marginTop: -10, color: startProblem ? "var(--red)" : undefined }}>
          {startProblem ?? startNote}
        </p>
      )}
      {chosen === "banner" && (
        <>
          <div className="g">
            <button className="it tall" disabled={uploading} onClick={() => file.current?.click()}>
              {picture?.preview ? (
                <img className="thumb" src={picture.preview} alt="" />
              ) : (
                <div className="tile" style={{ background: "#8e8e93" }}>
                  <Icon name="camera" size={17} />
                </div>
              )}
              <span>
                {w.bannerPicture}
                <small className="sub">{w.bannerPictureNote}</small>
              </span>
              <em className={picture ? "good" : ""}>
                {uploading ? w.uploading : picture ? w.addedPaper : w.add}
              </em>
            </button>
          </div>
          <input
            ref={file}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void pickPicture(f);
              e.target.value = "";
            }}
          />
        </>
      )}
      <div className="bar promo">
        <div className="promo-sum">
          <small>
            {chosen && length
              ? [lengthText, w.adPlace[chosen], startIso ? when(startIso) : null].filter(Boolean).join(" · ")
              : chosen
                ? w.chooseLength
                : w.whereWord}
          </small>
          <b>{length ? etb(price) : "—"}</b>
        </div>
        <button
          className="pill blue"
          disabled={!setupOk || uploading}
          onClick={() => {
            haptic();
            setError(null);
            setPaying(true);
          }}
        >
          {w.continueWord}
        </button>
      </div>
    </div>
  );
}

// ── A5: the staff Ads page ───────────────────────────────────

type AdTab = "check" | "running" | "ended" | "settings";

/** − and + for a number of seconds (T5). */
function Stepper({
  value,
  min,
  max,
  disabled,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  onChange: (n: number) => void;
}) {
  const w = t();
  return (
    <span className="stepper">
      <button
        aria-label={w.lessWord}
        disabled={disabled || value <= min}
        onClick={() => {
          haptic();
          onChange(value - 1);
        }}
      >
        −
      </button>
      <button
        aria-label={w.moreWord}
        disabled={disabled || value >= max}
        onClick={() => {
          haptic();
          onChange(value + 1);
        }}
      >
        +
      </button>
    </span>
  );
}

export function AdminAdsView({ me, nav }: { me: Me; nav: Nav }) {
  const w = t();
  // Remembered, so coming back from a place's settings lands on Settings again.
  const [tab, setTab] = useRemembered<AdTab>("admin.adsTab", "check");
  // Settings shows no list; it still loads the counts for the tabs.
  const list = useLoad(() => api<AdminAdList>(`/admin/ads?tab=${tab === "settings" ? "check" : tab}`), [tab]);
  const [askOff, setAskOff] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const boss = me.platformRole === "super_admin";
  const d = list.data;

  const setOn = async (on: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/switches/ads`, { method: "PUT", body: { on, note: null } });
      hapticNotify(on ? "success" : "warning");
      setAskOff(false);
      list.reload();
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const saveTiming = async (patch: { bannerEverySeconds?: number; bannerHoldSeconds?: number }) => {
    setBusy(true);
    setError(null);
    try {
      await api("/admin/ads/settings", { method: "PUT", body: patch });
      list.reload();
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const placeLine = (x: AdPlace, s: AdSettings) => {
    const on = s[x].lengths.filter((l) => l.on).length;
    if (!on) return w.notOfferedWord;
    const extra =
      x === "banner"
        ? w.slotsAtATime(s.banner.slots)
        : x === "search"
          ? w.onePerWord
          : w.oneInN(s.listing.every);
    return `${w.nLengths(on)} · ${extra}`;
  };
  const rowLine = (a: AdminAdList["ads"][number]) =>
    [
      w.adLength(a.minutes),
      etb(a.priceSantim),
      a.method ? `${w.paidBy} ${w.payMethod[a.method]}` : null,
      a.state === "scheduled" && a.startsAt && a.endsAt
        ? w.fromTo(when(a.startsAt), when(a.endsAt))
        : a.state !== "waiting" && a.endsAt
          ? w.runsUntil(when(a.endsAt))
          : null,
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <div className="app wide">
      <PageTitle text={w.adsWord} />
      {error && <Notice text={error} error />}
      {d && !d.on && <Notice text={w.adsSwitchedOffStaff} />}
      {d && d.on && !d.marketplace && <Notice text={w.adsMarketplaceOffStaff} />}
      {d && !PLACES.some((x) => d.settings[x].lengths.some((l) => l.on)) && (
        <Notice text={w.adsNoPricesStaff} />
      )}
      {d && d.methods.length === 0 && <Notice text={w.adsNoPayToStaff} />}
      <div className="seg">
        {(["check", "running", "ended", "settings"] as const).map((x) => (
          <button
            key={x}
            className={tab === x ? "s" : ""}
            onClick={() => {
              haptic();
              setTab(x);
            }}
          >
            {x === "check"
              ? w.toCheck
              : x === "running"
                ? w.runningWord
                : x === "ended"
                  ? w.endedWord
                  : w.settingsTab}
            {d && (x === "check" || x === "running") && d.counts[x] > 0 ? ` · ${d.counts[x]}` : ""}
          </button>
        ))}
      </div>
      {list.error && !d ? (
        <Failed text={list.error} retry={list.reload} />
      ) : !d ? (
        <Loading />
      ) : tab !== "settings" ? (
        d.ads.length === 0 ? (
          <p className="empty">{w.noAdsHere}</p>
        ) : (
          <div className="g">
            {d.ads.map((a) => {
              const who = a.shopName ?? a.sponsor ?? w.yeneStore;
              return (
                <button key={a.id} className="or" onClick={() => nav.go({ name: "adminAd", id: a.id })}>
                  <ShopTile name={who} logoUrl={a.logoUrl} colour={a.accentColor ?? "#2a78c0"} />
                  <div className="m">
                    <b>
                      {who} · {w.adPlace[a.place]}
                    </b>
                    <div className="v">{rowLine(a)}</div>
                  </div>
                  <Chev />
                </button>
              );
            })}
          </div>
        )
      ) : (
        <>
          <div className="gl">{w.homeBannersWord}</div>
          <div className="g">
            <div className="it kv step">
              <span>{w.bannerEveryLabel}</span>
              <em>{w.nSeconds(d.settings.bannerEverySeconds)}</em>
              {boss && (
                <Stepper
                  value={d.settings.bannerEverySeconds}
                  min={2}
                  max={15}
                  disabled={busy}
                  onChange={(n) => void saveTiming({ bannerEverySeconds: n })}
                />
              )}
            </div>
            <div className="it kv step">
              <span>{w.bannerHoldLabel}</span>
              <em>{w.nSeconds(d.settings.bannerHoldSeconds)}</em>
              {boss && (
                <Stepper
                  value={d.settings.bannerHoldSeconds}
                  min={2}
                  max={30}
                  disabled={busy}
                  onChange={(n) => void saveTiming({ bannerHoldSeconds: n })}
                />
              )}
            </div>
          </div>
          <p className="gl" style={{ marginTop: -10 }}>
            {w.bannerSpeedNote}
          </p>
          <div className="gl">{w.placesWord}</div>
          <div className="g">
            <div className="it">
              <span>{w.adsWord}</span>
              <Toggle
                on={d.on && !askOff}
                label={w.adsWord}
                disabled={!boss || busy}
                onChange={(on) => (on ? void setOn(true) : setAskOff(true))}
              />
            </div>
            {PLACES.map((x) =>
              boss ? (
                <button key={x} className="it kv" onClick={() => nav.go({ name: "adminAdPlace", place: x })}>
                  <span>{w.adPlace[x]}</span>
                  <em>{placeLine(x, d.settings)}</em>
                  <Chev />
                </button>
              ) : (
                <div key={x} className="it kv">
                  <span>{w.adPlace[x]}</span>
                  <em>{placeLine(x, d.settings)}</em>
                </div>
              ),
            )}
          </div>
          {askOff && (
            <div className="g">
              <div className="it tall">
                <span>
                  {w.turnOffAdsQ}
                  <small className="sub">{w.switchNote.ads}</small>
                </span>
              </div>
              <button className="it" disabled={busy} onClick={() => void setOn(false)}>
                <span className="lnk red" style={{ padding: 0 }}>
                  {w.turnOff}
                </span>
              </button>
              <button className="it" disabled={busy} onClick={() => setAskOff(false)}>
                <span className="lnk" style={{ padding: 0 }}>
                  {w.cancel}
                </span>
              </button>
            </div>
          )}
          {boss && (
            <div className="g">
              <button className="it" onClick={() => nav.go({ name: "adminHouseBanner" })}>
                <span className="lnk" style={{ padding: 0 }}>
                  {w.newHouseBanner}
                </span>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Super admin, T4: one length a place sells — a number and a unit, its price, and whether shops can buy it. */
function LengthEdit({
  initial,
  taken,
  placeName,
  onDone,
  onRemove,
  onCancel,
}: {
  initial: AdLength | null;
  taken: number[];
  placeName: string;
  onDone: (l: AdLength) => void;
  onRemove?: () => void;
  onCancel: () => void;
}) {
  const w = t();
  const first = initial ? splitLength(initial.minutes) : { n: 1, unit: "days" as AdUnit };
  const [n, setN] = useState(String(first.n));
  const [unit, setUnit] = useState<AdUnit>(first.unit);
  const [price, setPrice] = useState(initial ? String(initial.priceSantim / 100) : "");
  const [on, setOn] = useState(initial?.on ?? true);
  const minutes = /^\d{1,6}$/.test(n) ? Number(n) * UNIT_MINUTES[unit] : 0;
  const priceDigits = price.replace(/[,\s]/g, "");
  const priceOk = /^\d{1,7}$/.test(priceDigits);
  const priceSantim = priceOk ? Number(priceDigits) * 100 : 0;
  const inRange = minutes >= MIN_AD_MINUTES && minutes <= MAX_AD_MINUTES;
  const isTaken = taken.includes(minutes);
  // The server's rule: a length shops can buy needs a price.
  const ok = inRange && !isTaken && priceOk && (!on || priceSantim > 0);
  return (
    <div className="app" style={{ paddingBottom: 190 }}>
      <PageTitle text={initial ? w.editLength : w.addLength} />
      <div className="g">
        <label className="it">
          <label>{w.lengthWord}</label>
          <input inputMode="numeric" value={n} maxLength={6} onChange={(e) => setN(e.target.value)} />
        </label>
      </div>
      <div className="seg">
        {AD_UNITS.map((u) => (
          <button
            key={u}
            className={unit === u ? "s" : ""}
            onClick={() => {
              haptic();
              setUnit(u);
            }}
          >
            {w.unitWord[u]}
          </button>
        ))}
      </div>
      <div className="g">
        <label className="it">
          <label>{w.priceEtb}</label>
          <input inputMode="numeric" value={price} maxLength={9} onChange={(e) => setPrice(e.target.value)} />
        </label>
      </div>
      <div className="g">
        <div className="it">
          <span>{w.shopsCanBuyIt}</span>
          <Toggle on={on} label={w.shopsCanBuyIt} onChange={setOn} />
        </div>
      </div>
      <p className="gl" style={{ marginTop: -10, color: isTaken ? "var(--red)" : undefined }}>
        {isTaken
          ? w.lengthTaken
          : inRange && priceOk && priceSantim > 0
            ? w.lengthShownAs(w.adLength(minutes), etb(priceSantim), placeName)
            : w.lengthLimits}
      </p>
      {onRemove && (
        <div className="g">
          <button className="it" onClick={onRemove}>
            <span className="lnk red" style={{ padding: 0 }}>
              {w.removeLength}
            </span>
          </button>
        </div>
      )}
      <div className="bar col">
        <button
          className="pill blue"
          disabled={!ok}
          onClick={() => {
            haptic();
            onDone({ minutes, priceSantim, on });
          }}
        >
          {initial ? w.done : w.add}
        </button>
        <button className="pill grey" onClick={onCancel}>
          {w.cancel}
        </button>
      </div>
    </div>
  );
}

/** Super admin, T3: the lengths one place sells and their prices, and the place's own settings. */
export function AdminAdPlaceView({ place, nav }: { place: AdPlace; nav: Nav }) {
  const w = t();
  const list = useLoad(() => api<AdminAdList>(`/admin/ads?tab=running`), []);
  const [lengths, setLengths] = useState<AdLength[] | null>(null);
  const [extra, setExtra] = useState<string | null>(null);
  const [ahead, setAhead] = useState<string | null>(null);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useLeaveGuard(!busy && (lengths !== null || extra !== null || ahead !== null));
  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;
  const s = list.data?.settings;
  if (!s) return <Loading />;
  const ls = lengths ?? s[place].lengths;
  const extraText =
    extra ??
    (place === "banner" ? String(s.banner.slots) : place === "listing" ? String(s.listing.every) : "");
  const aheadText = ahead ?? String(s.aheadDays);
  const extraOk =
    place === "search" ||
    (/^\d{1,2}$/.test(extraText) &&
      (place === "banner" ? +extraText >= 1 && +extraText <= 5 : +extraText >= 3 && +extraText <= 20));
  const aheadOk = /^\d{1,2}$/.test(aheadText) && +aheadText >= 1 && +aheadText <= 90;

  if (editing !== null)
    return (
      <LengthEdit
        initial={editing === "new" ? null : (ls[editing] ?? null)}
        taken={ls.filter((_, i) => i !== editing).map((l) => l.minutes)}
        placeName={w.adPlace[place]}
        onDone={(l) => {
          const next = editing === "new" ? [...ls, l] : ls.map((x, i) => (i === editing ? l : x));
          setLengths(next.sort((a, b) => a.minutes - b.minutes));
          setEditing(null);
        }}
        onRemove={
          editing === "new"
            ? undefined
            : () => (setLengths(ls.filter((_, i) => i !== editing)), setEditing(null))
        }
        onCancel={() => setEditing(null)}
      />
    );

  const save = async () => {
    setBusy(true);
    setError(null);
    const body =
      place === "banner"
        ? { banner: { lengths: ls, slots: Number(extraText) } }
        : place === "listing"
          ? { listing: { lengths: ls, every: Number(extraText) } }
          : { search: { lengths: ls } };
    try {
      await api("/admin/ads/settings", { method: "PUT", body: { ...body, aheadDays: Number(aheadText) } });
      hapticNotify("success");
      nav.back();
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      <PageTitle text={w.adPlace[place]} />
      {error && <Notice text={error} error />}
      <div className="gl">{w.lengthsShopsCanBuy}</div>
      <div className="g">
        {ls.map((l, i) => (
          <div key={l.minutes} className="it kv">
            <button className="kv-btn" onClick={() => setEditing(i)}>
              <span>{w.adLength(l.minutes)}</span>
              <em>{etb(l.priceSantim)}</em>
            </button>
            <Toggle
              on={l.on}
              label={w.adLength(l.minutes)}
              disabled={busy || (!l.on && l.priceSantim === 0)}
              onChange={(on) => setLengths(ls.map((x, j) => (j === i ? { ...x, on } : x)))}
            />
          </div>
        ))}
      </div>
      <div className="g">
        <button className="it" disabled={ls.length >= 12} onClick={() => setEditing("new")}>
          <span className="lnk" style={{ padding: 0 }}>
            {w.addLength}
          </span>
        </button>
      </div>
      <p className="gl" style={{ marginTop: -10 }}>
        {w.lengthsNote}
      </p>
      <div className="gl">{w.placeWord}</div>
      <div className="g">
        {place !== "search" && (
          <label className="it">
            <label>{place === "banner" ? w.bannerSlots : w.listingEvery}</label>
            <input
              inputMode="numeric"
              value={extraText}
              maxLength={2}
              onChange={(e) => setExtra(e.target.value)}
            />
          </label>
        )}
        <label className="it">
          <label>{w.startUpTo}</label>
          <input
            inputMode="numeric"
            value={aheadText}
            maxLength={2}
            onChange={(e) => setAhead(e.target.value)}
          />
        </label>
      </div>
      <p className="gl" style={{ marginTop: -10 }}>
        {w.placeSettingsNote}
      </p>
      <div className="bar">
        <button className="pill blue" disabled={busy || !extraOk || !aheadOk} onClick={() => void save()}>
          {busy ? w.loading : w.save}
        </button>
      </div>
    </div>
  );
}

/** Super admin: a Yene Store banner, or another company's, that starts at once. */
export function AdminHouseBannerView({ nav }: { nav: Nav }) {
  const w = t();
  const [sponsor, setSponsor] = useState("");
  const [link, setLink] = useState("");
  const [days, setDays] = useState("7");
  const [price, setPrice] = useState("0");
  const [picture, setPicture] = useState<{ key: string; preview: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const daysOk = /^\d{1,2}$/.test(days) && +days >= 1 && +days <= 90;
  const priceOk = /^\d{1,7}$/.test(price.replace(/[,\s]/g, ""));
  const linkOk = link.trim() === "" || /^https:\/\/t\.me\/\S+$/.test(link.trim());
  const pick = async (f: File) => {
    setUploading(true);
    setError(null);
    try {
      setPicture(await uploadHouseBanner(f));
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setUploading(false);
    }
  };
  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const d = await api<AdDetail>("/admin/ads", {
        body: {
          sponsor: sponsor.trim() || null,
          pictureKey: picture!.key,
          linkUrl: link.trim() || null,
          days: Number(days),
          priceSantim: Number(price.replace(/[,\s]/g, "")) * 100,
        },
      });
      hapticNotify("success");
      nav.replace({ name: "adminAd", id: d.id });
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      <PageTitle text={w.houseBannerTitle} />
      {error && <Notice text={error} error />}
      {picture && (
        <div className="adban">
          <div className="adban-one still">
            <img src={picture.preview} alt="" />
            <span className="adban-by">{w.adBy(sponsor.trim() || w.yeneStore)}</span>
          </div>
        </div>
      )}
      <div className="g">
        <button className="it tall" disabled={uploading} onClick={() => file.current?.click()}>
          <div className="tile" style={{ background: "#8e8e93" }}>
            <Icon name="camera" size={17} />
          </div>
          <span>
            {w.bannerPicture}
            <small className="sub">{w.bannerPictureNote}</small>
          </span>
          <em className={picture ? "good" : ""}>
            {uploading ? w.uploading : picture ? w.addedPaper : w.add}
          </em>
        </button>
        <label className="it">
          <label>{w.sponsorName}</label>
          <input
            value={sponsor}
            maxLength={60}
            placeholder={w.sponsorHint}
            onChange={(e) => setSponsor(e.target.value)}
          />
        </label>
        <label className="it">
          <label>{w.linkWord}</label>
          <input
            value={link}
            maxLength={200}
            autoCapitalize="none"
            autoCorrect="off"
            placeholder={w.linkHint}
            onChange={(e) => setLink(e.target.value)}
          />
        </label>
        <label className="it">
          <label>{w.daysWord}</label>
          <input inputMode="numeric" value={days} maxLength={2} onChange={(e) => setDays(e.target.value)} />
        </label>
        <label className="it">
          <label>{w.agreedPrice}</label>
          <input inputMode="numeric" value={price} maxLength={9} onChange={(e) => setPrice(e.target.value)} />
        </label>
      </div>
      <p className="gl" style={{ marginTop: -10 }}>
        {w.agreedPriceNote}
      </p>
      <input
        ref={file}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void pick(f);
          e.target.value = "";
        }}
      />
      <div className="bar">
        <button
          className="pill blue"
          disabled={busy || uploading || !picture || !daysOk || !priceOk || !linkOk}
          onClick={() => void start()}
        >
          {busy ? w.loading : w.startBanner}
        </button>
      </div>
    </div>
  );
}

// ── A6: one ad for staff ─────────────────────────────────────

export function AdminAdView({ id, nav }: { id: number; nav: Nav }) {
  const w = t();
  const page = useLoad(() => api<AdDetail>(`/admin/ads/${id}`), [id]);
  const now = useNow();
  const [mode, setMode] = useState<"reject" | "stop" | "time" | null>(null);
  const [note, setNote] = useState("");
  const [refund, setRefund] = useState(false);
  const [kind, setKind] = useState<AdTimeChange["kind"]>("add");
  const [amount, setAmount] = useState("1");
  const [unit, setUnit] = useState<AdUnit>("hours");
  const [endDate, setEndDate] = useState("");
  const [endTime, setEndTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useLeaveGuard(!busy && mode !== null && note.trim() !== "");
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const a = page.data;
  if (!a) return <Loading />;
  const act = async (path: string, body: object = {}) => {
    setBusy(true);
    setError(null);
    try {
      page.setData(await api<AdDetail>(`/admin/ads/${id}/${path}`, { body }));
      hapticNotify("success");
      setMode(null);
      setNote("");
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const who = a.shop?.name ?? a.sponsor ?? w.yeneStore;
  const len = w.adLength(a.minutes);

  if (mode === "time" && a.endsAt) {
    const scheduled = a.state === "scheduled";
    const kinds: AdTimeChange["kind"][] = scheduled
      ? ["add", "remove", "end"]
      : ["add", "remove", "end", "now"];
    const amountMin = /^\d{1,6}$/.test(amount) ? Number(amount) * UNIT_MINUTES[unit] : 0;
    const endAt = Date.parse(a.endsAt);
    const newEnd =
      kind === "add"
        ? endAt + amountMin * 60_000
        : kind === "remove"
          ? endAt - amountMin * 60_000
          : kind === "end"
            ? Date.parse(addisIso(endDate, endTime) ?? "")
            : now;
    // The new end must still be ahead (and after the start); the server checks room and the 90 days.
    const floor = Math.max(now, a.startsAt ? Date.parse(a.startsAt) : 0);
    const timeOk =
      kind === "now" ||
      (Number.isFinite(newEnd) &&
        Math.floor(newEnd / 60_000) !== Math.floor(endAt / 60_000) &&
        newEnd > floor &&
        (kind === "end" || amountMin > 0));
    const change =
      kind === "add" || kind === "remove"
        ? { kind, minutes: amountMin }
        : kind === "end"
          ? { kind, endAt: Number.isFinite(newEnd) ? new Date(newEnd).toISOString() : "" }
          : { kind };
    return (
      <div className="app" style={{ paddingBottom: 190 }}>
        <PageTitle text={w.changeTime} />
        <p className="lead">
          {who} · {w.adPlace[a.place]}
          <br />
          <small>
            {scheduled && a.startsAt
              ? w.nowStartsEnds(when(a.startsAt), when(a.endsAt))
              : w.nowEnds(when(a.endsAt))}
          </small>
        </p>
        <div className="seg">
          {kinds.map((k) => (
            <button
              key={k}
              className={kind === k ? "s" : ""}
              onClick={() => {
                haptic();
                setKind(k);
              }}
            >
              {w.timeKind[k]}
            </button>
          ))}
        </div>
        {(kind === "add" || kind === "remove") && (
          <>
            <div className="g">
              <label className="it">
                <label>{w.amountWord}</label>
                <input
                  inputMode="numeric"
                  value={amount}
                  maxLength={6}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
            </div>
            <div className="seg">
              {AD_UNITS.map((u) => (
                <button
                  key={u}
                  className={unit === u ? "s" : ""}
                  onClick={() => {
                    haptic();
                    setUnit(u);
                  }}
                >
                  {w.unitWord[u]}
                </button>
              ))}
            </div>
          </>
        )}
        {kind === "end" && (
          <div className="g">
            <label className="it">
              <label>{w.dateWord}</label>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </label>
            <label className="it">
              <label>{w.timeWord}</label>
              <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
            </label>
          </div>
        )}
        <div className="g">
          <label className="it">
            <textarea
              value={note}
              maxLength={300}
              rows={3}
              placeholder={w.timeReasonHint}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        </div>
        <NeedLetters text={note} min={5} />
        {timeOk && (
          <p className="gl">
            {kind === "now" ? w.endNowPreview : w.newEndPreview(when(new Date(newEnd).toISOString()))}
          </p>
        )}
        {a.changes.length > 0 && (
          <>
            <div className="gl">{w.historyWord}</div>
            <div className="g">
              {a.changes.map((c, i) => (
                <div key={i} className="it tall">
                  <span>
                    <small className="sub">{changeLine(c, c.by ?? w.yeneStore)}</small>
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
        {error && <Notice text={error} error />}
        <div className="bar col">
          <button
            className={`pill ${kind === "now" ? "red" : "blue"}`}
            disabled={busy || !timeOk || letters(note) < 5}
            onClick={() => void act("time", { change, note: note.trim() })}
          >
            {busy ? w.loading : w.saveChange}
          </button>
          <button className="pill grey" disabled={busy} onClick={() => setMode(null)}>
            {w.cancel}
          </button>
        </div>
      </div>
    );
  }

  if (mode === "reject" || mode === "stop")
    return (
      <div className="app" style={{ paddingBottom: 190 }}>
        <PageTitle text={mode === "reject" ? w.rejectAdQ : w.stopAdQ} />
        <p className="lead">{mode === "reject" ? w.rejectAdNote : w.stopAdNote}</p>
        <div className="g">
          <label className="it">
            <textarea
              value={note}
              maxLength={300}
              rows={3}
              placeholder={w.rejectReasonHint}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        </div>
        <NeedLetters text={note} min={5} />
        {mode === "reject" && a.payment && (
          <div className="g">
            <div className="it tall">
              <span>
                {w.moneyReceived}
                <small className="sub">{w.moneyReceivedNote}</small>
              </span>
              <Toggle on={refund} label={w.moneyReceived} disabled={busy} onChange={setRefund} />
            </div>
          </div>
        )}
        {error && <Notice text={error} error />}
        <div className="bar col">
          <button
            className="pill red"
            disabled={busy || letters(note) < 5}
            onClick={() =>
              void act(mode, mode === "reject" ? { note: note.trim(), refund } : { note: note.trim() })
            }
          >
            {mode === "reject" ? w.reject : w.stopWord}
          </button>
          <button className="pill grey" disabled={busy} onClick={() => setMode(null)}>
            {w.cancel}
          </button>
        </div>
      </div>
    );

  const waiting = a.state === "waiting";
  const live = a.state === "running" || a.state === "scheduled";
  const openTime = () => {
    const end = addisParts(a.endsAt ?? new Date());
    setKind("add");
    setAmount("1");
    setUnit("hours");
    setEndDate(end.date);
    setEndTime(end.time);
    setNote("");
    setError(null);
    setMode("time");
  };
  return (
    <div className="app" style={{ paddingBottom: waiting || live ? 120 : 40 }}>
      <PageTitle text={waiting ? w.adToCheck : w.adWordTitle} />
      {error && <Notice text={error} error />}
      {a.pictureUrl && (
        <div className="adban">
          <div className="adban-one still">
            <img src={a.pictureUrl} alt="" />
            <span className="adban-by">{w.adBy(who)}</span>
          </div>
        </div>
      )}
      <div className="g nt lvs">
        {a.shopId ? (
          <button className="it kv" onClick={() => nav.go({ name: "adminShop", id: a.shopId! })}>
            <span>{w.shopWord}</span>
            <em>{who}</em>
            <Chev />
          </button>
        ) : (
          <div className="it kv">
            <span>{w.sponsorName}</span>
            <em>{who}</em>
          </div>
        )}
        <div className="it kv">
          <span>{w.placeWord}</span>
          <em>{w.adPlace[a.place]}</em>
        </div>
        {a.product && (
          <div className="it kv">
            <span>{w.productWord}</span>
            <em>{a.product.name}</em>
          </div>
        )}
        {a.words && (
          <div className="it kv">
            <span>{w.wordsWord}</span>
            <em>{a.words.join(", ")}</em>
          </div>
        )}
        <div className="it kv">
          <span>{w.lengthWord}</span>
          <em>{len}</em>
        </div>
        <div className="it kv">
          <span>{w.runsWord}</span>
          <em>
            {a.startsAt && a.endsAt
              ? w.fromTo(when(a.startsAt), when(a.endsAt))
              : a.wantStartAt
                ? w.runsFromChosen(when(a.wantStartAt), len)
                : w.runsFromApprovalLen(len)}
          </em>
        </div>
        <div className="it kv">
          <span>{w.paidWord}</span>
          <em>
            {a.payment
              ? `${etb(a.payment.amountSantim)} · ${w.payMethod[a.payment.method]}`
              : etb(a.priceSantim)}
          </em>
        </div>
        {a.payment && (
          <div className="it kv">
            <span>{w.transactionNumber}</span>
            <em style={{ userSelect: "all" }}>{a.payment.reference}</em>
          </div>
        )}
        {a.payment && (
          <button
            className="it"
            disabled={!a.payment.hasReceipt}
            onClick={() => nav.go({ name: "adminReceipt", id: a.payment!.id, title: w.receiptPhoto })}
          >
            <div className="tile" style={{ background: "#8e8e93" }}>
              <Icon name="doc" size={17} />
            </div>
            <span>{w.receiptPhoto}</span>
            <Chev />
          </button>
        )}
        {a.note && (
          <div className="it tall">
            <span>
              {w.reasonLabel}
              <small className="sub">{a.note}</small>
            </span>
          </div>
        )}
      </div>
      {!waiting && a.state !== "rejected" && (
        <div className="stats ad-stats">
          <div>
            <b>{a.seen.toLocaleString("en-US")}</b>
            <small>{w.sawIt}</small>
          </div>
          <div>
            <b>{a.tapped.toLocaleString("en-US")}</b>
            <small>{w.tappedWord}</small>
          </div>
          <div>
            <b>{a.ordered.toLocaleString("en-US")}</b>
            <small>{w.orderedWord}</small>
          </div>
        </div>
      )}
      {a.changes.length > 0 && (
        <>
          <div className="gl">{w.timeChangesWord}</div>
          <div className="g">
            {a.changes.map((c, i) => (
              <div key={i} className="it tall">
                <span>
                  <small className="sub">{changeLine(c, c.by ?? w.yeneStore)}</small>
                </span>
              </div>
            ))}
          </div>
        </>
      )}
      {waiting && <p className="gl">{w.adCheckNote}</p>}
      {waiting && (
        <div className="bar col">
          <div className="pair">
            <button
              className="pill grey danger"
              disabled={busy}
              onClick={() => {
                setNote("");
                setRefund(false);
                setError(null);
                setMode("reject");
              }}
            >
              {w.reject}
            </button>
            <button className="pill blue" disabled={busy} onClick={() => void act("approve")}>
              {busy ? w.loading : w.approve}
            </button>
          </div>
        </div>
      )}
      {live && (
        <div className="bar col">
          <div className="pair">
            <button
              className="pill grey danger"
              disabled={busy}
              onClick={() => {
                setNote("");
                setError(null);
                setMode("stop");
              }}
            >
              {w.stopAd}
            </button>
            <button className="pill blue" disabled={busy} onClick={openTime}>
              {w.changeTime}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { api, ApiError, type Me, type PayMethod } from "../lib/api";
import { useFormKey } from "../lib/form-key";
import { dateLocale, t } from "../lib/i18n";
import { ts } from "../lib/i18n-sell";
import { initials } from "../lib/initials";
import { referenceOk } from "../lib/letters";
import { useLeaveGuard, allowLeave } from "../lib/leave-guard";
import { useDebounced, useLoad, useOffFeatures } from "../lib/load";
import { etb } from "../lib/money";
import { sharePhone } from "../lib/phone";
import { useRemembered } from "../lib/remember";
import {
  CONDITIONS,
  daysLeft,
  ID_KINDS,
  placeFor,
  say,
  thingPhoto,
  type Condition,
  type IdKind,
  type OwnThing,
  type SellChoices,
  type SellPage,
  type ThingCard,
  type ThingList,
  type ThingPage,
  type ThingStatus,
} from "../lib/sell";
import { shareCard } from "../lib/share";
import { askToMessage, haptic, hapticNotify } from "../lib/telegram";
import { toSantim } from "../lib/variants";
import { PayForm } from "./BillingViews";
import { Switch } from "./DeliveryView";
import { Field, PhotoBox } from "./FormParts";
import { Ask, Choices, Row } from "./MoneyParts";
import { PhotoPicks, type Picked } from "./PhotoParts";
import { Center, Chev, Failed, Loading, Notice, PageTitle } from "./common";

/**
 * Sell one thing (1 January 2027, design-renders-2027-01-01-six/6-sell.png): a person sells
 * something used without a shop. The team checks their ID once, and looks at each thing before
 * buyers see it. Buyers see plainly that it is a person and not a shop.
 */

const errorText = (err: unknown) => (err instanceof Error ? err.message : t().tryAgain);
const day = (iso: string) =>
  new Date(iso).toLocaleDateString(dateLocale(), {
    timeZone: "Africa/Addis_Ababa",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const CHIP: Record<ThingStatus, string> = {
  unpaid: "wa",
  waiting: "wa",
  live: "ok",
  ended: "no",
  sold: "ac",
  declined: "no",
  removed: "no",
};

export function ThingPicture({ src, big }: { src: string | null; big?: boolean }) {
  return src ? (
    <img className={big ? "sl-hero" : "sl-ph"} src={src} alt="" loading={big ? undefined : "lazy"} />
  ) : (
    <div className={`${big ? "sl-hero" : "sl-ph"} none`}>
      <Icon name="tag" size={big ? 60 : 22} />
    </div>
  );
}

// ── The seller ───────────────────────────────────────────────

/** "Sell": one thing or a shop, and what this person has for sale now. */
export function SellOneView({ me, setMe, nav }: { me: Me; setMe: (m: Me) => void; nav: Nav }) {
  const s = ts();
  const w = t();
  const off = useOffFeatures().has("sell_one");
  const page = useLoad(() => api<SellPage>("/sell"), []);
  const [asking, setAsking] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const d = page.data;
  if (!d) return <Loading />;
  const hasPhone = d.phone || Boolean(me.phone);
  const place = placeFor(d);
  const next = () =>
    nav.go(
      d.id.status === "none" || d.id.status === "ask" ? { name: "marketSellId" } : { name: "marketSellForm" },
    );
  const start = () => {
    haptic();
    setError(null);
    if (!hasPhone) setAsking(true);
    else if (d.id.status === "declined") setError(s.idDeclined);
    else if (place === "full") setError(s.fullFoot);
    else next();
  };
  const askPhone = async () => {
    setWaiting(true);
    try {
      const r = await sharePhone(me);
      if (r && "me" in r) {
        setMe(r.me);
        setAsking(false);
        page.reload();
      } else if (r) setError(r.error);
    } finally {
      setWaiting(false);
    }
  };
  return (
    <div className="app">
      <PageTitle text={s.sell} />
      {error && <Notice text={error} error />}
      <div className="sl-two">
        {!off && (
          <button onClick={start}>
            <span className="sl-pic" style={{ background: "#ff9500" }}>
              <Icon name="tag" size={28} />
            </span>
            <b>{s.sellOne}</b>
            <small>{s.sellOneSub}</small>
          </button>
        )}
        <button onClick={() => nav.go({ name: "apply" })}>
          <span className="sl-pic" style={{ background: "#2a78c0" }}>
            <Icon name="shop" size={28} />
          </span>
          <b>{s.openShop}</b>
          <small>{s.openShopSub}</small>
        </button>
      </div>
      {off && <p className="foot">{s.paused}</p>}
      {asking && !hasPhone && (
        <>
          <div className="g">
            <button className="it" disabled={waiting} onClick={() => void askPhone()}>
              <div className="tile" style={{ background: "#34c759" }}>
                <Icon name="phone" size={18} />
              </div>
              <span className="sl-link">{waiting ? w.phoneWaiting : s.sharePhone}</span>
            </button>
          </div>
          <p className="foot">
            {s.phoneFirst} {s.phoneNotShown}
          </p>
        </>
      )}
      {!off && (d.id.status === "ask" || d.id.status === "declined") && (
        <div className="g">
          <Row
            icon="people"
            colour="#ff3b30"
            label={d.id.status === "ask" ? s.idAsk : s.idDeclined}
            sub={[d.id.note, d.id.againAt && s.idDeclinedUntil(day(d.id.againAt))].filter(Boolean).join(" ")}
            onClick={
              d.id.status === "ask" || (d.id.againAt && daysLeft(d.id.againAt) === 0)
                ? () => nav.go({ name: "marketSellId" })
                : undefined
            }
          />
        </div>
      )}
      {d.things.length > 0 && (
        <>
          <div className="gl">{s.yoursNow}</div>
          <div className="g">
            {d.things.map((x) => (
              <MyRow key={x.id} x={x} onOpen={() => nav.go({ name: "marketSellOne", id: x.id })} />
            ))}
          </div>
        </>
      )}
      {!off && (
        <p className="foot">
          {[
            s.freeFoot(d.free),
            d.feeSantim > 0 && d.pay.methods.length > 0 && s.feeFoot(etb(d.feeSantim), d.days),
            place === "full" && s.fullFoot,
            d.id.status === "waiting" && s.idWaiting,
            d.id.checkedAt && s.idChecked(day(d.id.checkedAt)),
          ]
            .filter(Boolean)
            .join(" ")}
        </p>
      )}
    </div>
  );
}

function MyRow({ x, onOpen }: { x: SellPage["things"][number]; onOpen: () => void }) {
  const s = ts();
  const line =
    x.status === "live"
      ? [s.opened(x.opened), s.questionsN(x.questions), x.endsAt && s.daysLeft(daysLeft(x.endsAt))]
      : [s.status[x.status]];
  return (
    <button className="it tall" onClick={onOpen}>
      <ThingPicture src={x.photo} />
      <span>
        {x.name}
        <small className="sub">{line.filter(Boolean).join(" · ")}</small>
      </span>
      <Chev />
    </button>
  );
}

/** The ID photo, once. It goes to the private bucket and is never shown back. */
export function SellIdView({ nav }: { nav: Nav }) {
  const s = ts();
  const file = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<IdKind | null>(null);
  const [photo, setPhoto] = useState<{ key: string; preview: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The preview is this phone's own copy; it goes with the page.
  useEffect(() => () => void (photo && URL.revokeObjectURL(photo.preview)), [photo]);
  const pick = async (f: File) => {
    setUploading(true);
    setError(null);
    try {
      setPhoto(await thingPhoto("id", f));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setUploading(false);
    }
  };
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await api("/sell/id", { body: { kind, key: photo!.key } });
      hapticNotify("success");
      nav.replace({ name: "marketSellForm" });
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      <PageTitle text={s.idTitle} />
      <p className="lead">{s.idLead}</p>
      {error && <Notice text={error} error />}
      <div className="gl">{s.idWhich}</div>
      <Choices options={ID_KINDS.map((k) => ({ id: k, label: s.idKind[k] }))} value={kind} onPick={setKind} />
      <div className="fqs">
        <Field label={s.idPhoto} hint={s.idPhotoHint} htmlFor="sell-id">
          <PhotoBox
            id="sell-id"
            preview={photo?.preview}
            added={photo !== null}
            busy={uploading}
            disabled={uploading || busy}
            onPick={() => file.current?.click()}
          />
        </Field>
        <p className="fq-h fq-foot">{s.idPrivacy}</p>
      </div>
      <input
        ref={file}
        type="file"
        accept="image/*"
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
          disabled={!kind || !photo || uploading || busy}
          onClick={() => void send()}
        >
          {busy ? t().loading : s.idSend}
        </button>
      </div>
    </div>
  );
}

/** The fee for one more thing, paid like a plan: the details, the number and the receipt. */
function useFee(page: SellPage | null) {
  const [method, setMethod] = useState<PayMethod | null>(null);
  const [reference, setReference] = useState("");
  const [receipt, setReceipt] = useState<{ key: string; preview: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const pick = async (f: File, onError: (text: string) => void) => {
    setUploading(true);
    try {
      setReceipt(await thingPhoto("fee", f));
    } catch (err) {
      onError(errorText(err));
    } finally {
      setUploading(false);
    }
  };
  const m = method ?? page?.pay.methods[0] ?? null;
  const ready = m !== null && referenceOk(reference) && receipt !== null && !uploading;
  return {
    method,
    setMethod,
    reference,
    setReference,
    receipt,
    uploading,
    pick,
    ready,
    body: () =>
      ready
        ? { method: m, reference: reference.trim(), receiptKey: receipt.key, amountSantim: page!.feeSantim }
        : undefined,
  };
}
function FeeForm({
  page,
  fee,
  onError,
}: {
  page: SellPage;
  fee: ReturnType<typeof useFee>;
  onError: (text: string) => void;
}) {
  return (
    <PayForm
      amountSantim={page.feeSantim}
      methods={page.pay.methods}
      payTo={page.pay.to}
      method={fee.method}
      onMethod={fee.setMethod}
      reference={fee.reference}
      onReference={fee.setReference}
      hasReceipt={fee.receipt !== null}
      preview={fee.receipt?.preview ?? null}
      uploading={fee.uploading}
      onPickReceipt={(f) => void fee.pick(f, onError)}
    />
  );
}

/** The form: a new thing, or a change of one they have. */
export function ThingFormView({
  id,
  me,
  onAllowed,
  nav,
}: {
  id?: string;
  me: Me;
  onAllowed: () => void;
  nav: Nav;
}) {
  const s = ts();
  const w = t();
  const load = useLoad(
    async () => ({
      choices: await api<SellChoices>("/sell/choices"),
      page: await api<SellPage>("/sell"),
      old: id ? await api<OwnThing>(`/sell/things/${id}`) : null,
    }),
    [id],
  );
  const [sent, setSent] = useState<"free" | "paid" | null>(null);
  if (load.error && !load.data) return <Failed text={load.error} retry={load.reload} />;
  if (!load.data) return <Loading />;
  if (sent)
    return (
      <>
        <PageTitle text={s.sell} />
        <Center
          ring={{ icon: "check", tone: "green" }}
          title={s.sentTitle}
          text={sent === "paid" ? s.sentPaid : s.sentText}
          action={
            me.canMessage
              ? { label: s.yoursNow, onClick: () => nav.backTo({ name: "marketSell" }) }
              : { label: w.turnOn, onClick: () => void askToMessage().then((ok) => ok && onAllowed()) }
          }
        />
      </>
    );
  return <ThingForm key={id ?? "new"} {...load.data} onSent={setSent} nav={nav} />;
}

const OTHER = "*other*";
function ThingForm({
  choices,
  page,
  old,
  onSent,
  nav,
}: {
  choices: SellChoices;
  page: SellPage;
  old: OwnThing | null;
  onSent: (how: "free" | "paid") => void;
  nav: Nav;
}) {
  const s = ts();
  const w = t();
  const key = useFormKey();
  const known = old ? choices.areas.some((a) => a.key === old.areaKey) : true;
  const [photos, setPhotos] = useState<Picked[]>(old?.photos ?? []);
  const [name, setName] = useState(old?.name ?? "");
  const [price, setPrice] = useState(old ? String(old.priceSantim / 100) : "");
  const [talks, setTalks] = useState(old?.talks ?? true);
  const [category, setCategory] = useState(old?.category ?? "");
  const [condition, setCondition] = useState<Condition | null>(old?.condition ?? null);
  const [area, setArea] = useState(old ? (known ? old.areaKey : OTHER) : "");
  const [typed, setTyped] = useState(known ? "" : (old?.areaKey ?? ""));
  const [description, setDescription] = useState(old?.description ?? "");
  const [showPhone, setShowPhone] = useState(old?.showPhone ?? false);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  // Decided by the page's numbers, and again by the server's answer when those are old.
  const [due, setDue] = useState(!old && placeFor(page) === "fee");
  const fee = useFee(page);
  useLeaveGuard(
    !busy &&
      (photos.map((p) => p.key).join() !== (old?.photos ?? []).map((p) => p.key).join() ||
        name !== (old?.name ?? "") ||
        description !== (old?.description ?? "")),
  );

  const santim = toSantim(price);
  const place = area === OTHER ? typed.trim() : area;
  const missing = !photos.length
    ? s.need.photos
    : name.trim().length < 3
      ? s.need.name
      : !santim
        ? s.need.price
        : !category
          ? s.need.category
          : !condition
            ? s.need.condition
            : place.length < 2
              ? s.need.area
              : null;

  const send = async () => {
    setTried(true);
    setError(null);
    if (missing) return setError(missing);
    setBusy(true);
    const body = {
      name: name.trim(),
      priceSantim: santim,
      talks,
      category,
      condition,
      area: place,
      description: description.trim() || null,
      showPhone,
      photos: photos.map((p) => p.key),
    };
    try {
      if (old) {
        await api(`/sell/things/${old.id}`, { method: "PUT", body });
        hapticNotify("success");
        allowLeave();
        nav.back();
        return;
      }
      await api("/sell/things", { body: key.with({ ...body, ...(due ? { fee: fee.body() } : {}) }) });
      key.done();
      hapticNotify("success");
      allowLeave();
      onSent(due ? "paid" : "free");
    } catch (err) {
      hapticNotify("error");
      // The free places were used meanwhile, on another phone: now it costs the fee.
      if (err instanceof ApiError && err.fields?.fee === "Due") setDue(true);
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <div className="app" style={{ paddingBottom: 130 }}>
      <PageTitle text={old ? s.editTitle : s.formTitle} />
      {error && <Notice text={error} error />}
      {old?.status === "declined" && old.note && <Notice text={old.note} />}
      <PhotoPicks
        photos={photos}
        onChange={setPhotos}
        max={6}
        upload={(f) => thingPhoto("thing", f)}
        onBusy={setUploading}
        onError={setError}
      />
      <p className="foot sl-under">{s.photosHint}</p>
      <div className="fqs">
        <Field label={s.name} htmlFor="th-name">
          <input
            id="th-name"
            className="fq-in"
            value={name}
            placeholder={s.nameHint}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label={s.price} htmlFor="th-price">
          <input
            id="th-price"
            className="fq-in"
            value={price}
            inputMode="decimal"
            placeholder="0"
            maxLength={13}
            onChange={(e) => setPrice(e.target.value.replace(/[^\d.,]/g, ""))}
          />
        </Field>
        <Field label={s.category} htmlFor="th-kind">
          <select
            id="th-kind"
            className={`fq-in${category ? " set" : ""}`}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">{w.choose}</option>
            {choices.kinds.map((k) => (
              <option key={k.key} value={k.key}>
                {say(k.label)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={s.condition} htmlFor="th-cond">
          <select
            id="th-cond"
            className={`fq-in${condition ? " set" : ""}`}
            value={condition ?? ""}
            onChange={(e) => setCondition((e.target.value || null) as Condition | null)}
          >
            <option value="">{w.choose}</option>
            {CONDITIONS.map((c) => (
              <option key={c} value={c}>
                {s.conditions[c]}
              </option>
            ))}
          </select>
        </Field>
        <Field label={s.area} htmlFor="th-area">
          <select
            id="th-area"
            className={`fq-in${area ? " set" : ""}`}
            value={area}
            onChange={(e) => setArea(e.target.value)}
          >
            <option value="">{w.choose}</option>
            {choices.areas.map((a) => (
              <option key={a.key} value={a.key}>
                {say(a.label)}
              </option>
            ))}
            <option value={OTHER}>{s.areaOther}</option>
          </select>
          {area === OTHER && (
            <input
              className="fq-in"
              value={typed}
              aria-label={s.areaHint}
              placeholder={s.areaHint}
              maxLength={40}
              onChange={(e) => setTyped(e.target.value)}
            />
          )}
        </Field>
        <Field label={s.description} optional htmlFor="th-more">
          <textarea
            id="th-more"
            className="fq-in fq-area"
            value={description}
            placeholder={s.descriptionHint}
            maxLength={1000}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
      </div>
      <div className="g nt">
        <div className="it">
          <span>{s.talks}</span>
          <Switch on={talks} label={s.talks} onChange={setTalks} />
        </div>
        <div className="it tall">
          <span>
            {s.showPhone}
            <small className="sub">{showPhone ? s.showPhoneOn : s.showPhoneOff}</small>
          </span>
          <Switch on={showPhone} label={s.showPhone} onChange={setShowPhone} />
        </div>
      </div>
      {due && (
        <>
          <div className="gl">{s.payTitle}</div>
          <p className="foot sl-under">{s.feeSay(etb(page.feeSantim), page.days)}</p>
          <FeeForm page={page} fee={fee} onError={setError} />
        </>
      )}
      <p className="foot">{old ? s.editFoot : s.formFoot(page.days)}</p>
      <div className="bar col">
        {tried && missing && <p className="sl-lead">{missing}</p>}
        <button
          className="pill blue"
          disabled={busy || uploading || (due && !fee.ready)}
          onClick={() => void send()}
        >
          {busy ? w.loading : old ? s.saveIt : s.sendIt}
        </button>
      </div>
    </div>
  );
}

/** One of their own: how it does, and what they can do with it. */
export function MyThingView({ id, nav }: { id: string; nav: Nav }) {
  const s = ts();
  const w = t();
  const load = useLoad(() => api<OwnThing>(`/sell/things/${id}`), [id]);
  const page = useLoad(() => api<SellPage>("/sell"), [id]);
  const [asking, setAsking] = useState<"sold" | "off" | null>(null);
  const [paying, setPaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const fee = useFee(page.data);
  if (load.error && !load.data) return <Failed text={load.error} retry={load.reload} />;
  const x = load.data;
  if (!x || !page.data) return page.error ? <Failed text={page.error} retry={page.reload} /> : <Loading />;
  const row = page.data.things.find((y) => y.id === id);
  const payment = row?.payment ?? null;
  const left = x.endsAt ? daysLeft(x.endsAt) : 0;

  const act = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await fn();
      hapticNotify("success");
      setAsking(null);
      if (after) after();
      load.reload();
      page.reload();
    } catch (err) {
      hapticNotify("error");
      if (err instanceof ApiError && err.fields?.fee === "Due") setPaying(true);
      if (err instanceof ApiError && err.fields?.id === "Needed") nav.go({ name: "marketSellId" });
      setAsking(null);
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const renew = () =>
    void act(
      () => api(`/sell/things/${id}/renew`, { method: "POST", body: paying ? { fee: fee.body() } : {} }),
      () => {
        setDone(paying ? s.sentPaid : s.renewed);
        setPaying(false);
      },
    );
  const canRenew = (x.status === "live" && !x.extra) || x.status === "ended";
  const canPay = x.status === "unpaid" && payment?.status !== "waiting" && page.data.feeSantim > 0;

  return (
    <div className="app" style={{ paddingBottom: paying ? 130 : 40 }}>
      <PageTitle text={s.sell} />
      {error && <Notice text={error} error />}
      {done && <Notice text={done} />}
      <div className="g">
        <div className="it tall">
          <ThingPicture src={x.photo} />
          <span>
            {x.name}
            <small className="sub">
              {[etb(x.priceSantim), say(x.area), x.status === "live" && x.endsAt && s.until(day(x.endsAt))]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </span>
          <em>
            <span className={`cp ${CHIP[x.status]}`}>{s.status[x.status]}</span>
          </em>
        </div>
      </div>
      {x.note && <Notice text={x.note} />}
      {x.status === "unpaid" && (
        <p className="foot">{payment?.status === "waiting" ? s.payWaiting : (payment?.note ?? "")}</p>
      )}
      {!paying && (
        <div className="g">
          {x.status === "live" && (
            <>
              <Row
                icon="bag"
                colour="#34c759"
                label={s.seeAsBuyer}
                sub={[s.opened(x.opened), s.daysLeft(left)].join(" · ")}
                onClick={() => nav.go({ name: "marketThing", id })}
              />
              <Row
                icon="chat"
                colour="#5856d6"
                label={s.questions}
                value={row?.questions || undefined}
                onClick={() => nav.go({ name: "marketQuestions" })}
              />
            </>
          )}
          {x.status !== "sold" && (
            <Row
              icon="brush"
              colour="#2a78c0"
              label={s.change}
              onClick={() => nav.go({ name: "marketSellForm", id })}
            />
          )}
          {canRenew && (
            <Row
              icon="clock"
              colour="#ff9500"
              label={x.status === "ended" ? s.renewAgain : s.renew(page.data.days)}
              onClick={busy ? undefined : renew}
            />
          )}
          {canPay && <Row icon="cash" colour="#ff9500" label={s.payAgain} onClick={() => setPaying(true)} />}
          {["live", "ended", "waiting"].includes(x.status) && (
            <Row icon="check" colour="#34c759" label={s.sold} onClick={() => setAsking("sold")} />
          )}
          <Row icon="trash" colour="#ff3b30" label={s.takeOff} onClick={() => setAsking("off")} />
        </div>
      )}
      {paying && (
        <>
          <div className="gl">{s.payTitle}</div>
          <p className="foot sl-under">{s.feeSay(etb(page.data.feeSantim), page.data.days)}</p>
          <FeeForm page={page.data} fee={fee} onError={setError} />
          <div className="bar">
            <button className="pill grey" disabled={busy} onClick={() => setPaying(false)}>
              {w.cancel}
            </button>
            <button className="pill blue" disabled={busy || !fee.ready} onClick={renew}>
              {busy ? w.loading : s.sendIt}
            </button>
          </div>
        </>
      )}
      {asking === "sold" && (
        <Ask
          text={s.soldAsk}
          yes={s.soldYes}
          no={s.no}
          busy={busy}
          onNo={() => setAsking(null)}
          onYes={() => void act(() => api(`/sell/things/${id}/sold`, { method: "POST", body: {} }))}
        />
      )}
      {asking === "off" && (
        <Ask
          text={s.takeOffAsk}
          yes={s.takeOff}
          no={s.no}
          busy={busy}
          onNo={() => setAsking(null)}
          onYes={() =>
            void act(
              () => api(`/sell/things/${id}`, { method: "DELETE" }),
              () => nav.backTo({ name: "marketSell" }),
            )
          }
        />
      )}
    </div>
  );
}

// ── Buyers ───────────────────────────────────────────────────

function ThingTile({ x, nav }: { x: ThingCard; nav: Nav }) {
  const s = ts();
  return (
    <button className="card" onClick={() => nav.go({ name: "marketThing", id: x.id })}>
      <div className="ph">
        {x.photo ? <img src={x.photo} alt="" loading="lazy" /> : <Icon name="tag" size={44} stroke={1.2} />}
      </div>
      <div className="ct">{x.name}</div>
      <div className="cm">{[s.conditions[x.condition], say(x.area)].join(" · ")}</div>
      <div className="pr">{etb(x.priceSantim)}</div>
    </button>
  );
}

/** "From people": everything sold without a shop, by kind, with a search of its own. */
export function ThingsView({ q: start, nav }: { q?: string; nav: Nav }) {
  const s = ts();
  const w = t();
  const [q, setQ] = useRemembered(`things:q:${start ?? ""}`, start ?? "");
  const [kind, setKind] = useRemembered<string | null>("things:kind", null);
  const words = useDebounced(q.trim());
  const path = `/things?${new URLSearchParams({ ...(words && { q: words }), ...(kind && { category: kind }) })}`;
  const load = useLoad(() => api<ThingList>(path).then((d) => ({ ...d, path })), [path]);
  const [more, setMore] = useState<{ path: string; rows: ThingCard[]; next: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const d = load.data?.path === path ? load.data : null;
  const extra = more?.path === path ? more : null;
  const rows = [...(d?.things ?? []), ...(extra?.rows ?? [])];
  const next = extra ? extra.next : (d?.next ?? null);
  const loadMore = async () => {
    setBusy(true);
    try {
      const p = await api<ThingList>(`${path}&after=${next}`);
      setMore({ path, rows: [...(extra?.rows ?? []), ...p.things], next: p.next });
    } catch {
      // The button stays.
    } finally {
      setBusy(false);
    }
  };
  const kinds = load.data?.kinds ?? [];
  return (
    <div className="app plain">
      <PageTitle text={s.fromPeople} />
      <label className="search">
        <Icon name="search" size={18} />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={s.searchThings}
          enterKeyHint="search"
          maxLength={60}
        />
      </label>
      {kinds.length > 0 && (
        <div className="chips">
          <button className={`chip${kind === null ? " s" : ""}`} onClick={() => setKind(null)}>
            {s.all}
          </button>
          {kinds.map((k) => (
            <button
              key={k.key}
              className={`chip${kind === k.key ? " s" : ""}`}
              onClick={() => {
                haptic();
                setKind(k.key);
              }}
            >
              {say(k.label)}
            </button>
          ))}
        </div>
      )}
      {load.error && !d ? (
        <Failed text={load.error} retry={load.reload} />
      ) : !d ? (
        <Loading />
      ) : rows.length === 0 ? (
        <p className="empty">{words || kind ? s.noThingsFor : s.noThings}</p>
      ) : (
        <div className="grid">
          {rows.map((x) => (
            <ThingTile key={x.id} x={x} nav={nav} />
          ))}
        </div>
      )}
      {d && next !== null && (
        <div style={{ padding: "0 16px 18px" }}>
          <button className="pill grey" disabled={busy} onClick={() => void loadMore()}>
            {busy ? w.loading : w.showMore}
          </button>
        </div>
      )}
      <div className="g">
        <Row icon="tag" colour="#ff9500" label={s.sellOne} onClick={() => nav.go({ name: "marketSell" })} />
      </div>
    </div>
  );
}

/** One thing, as buyers see it. */
export function ThingView({ id, nav }: { id: string; nav: Nav }) {
  const s = ts();
  const w = t();
  const load = useLoad(() => api<ThingPage>(`/things/${id}`), [id]);
  const askOff = useOffFeatures().has("questions");
  const [photo, setPhoto] = useState(0);
  const [phone, setPhone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (load.error && !load.data) return <Failed text={load.error} retry={load.reload} />;
  const x = load.data;
  if (!x)
    return (
      <div className="app plain">
        <Loading />
      </div>
    );
  const photos = x.photos.length ? x.photos : [null];
  const call = async () => {
    haptic();
    setError(null);
    try {
      const r = await api<{ phone: string }>(`/things/${id}/phone`, { method: "POST" });
      setPhone(r.phone);
    } catch (err) {
      setError(errorText(err));
    }
  };
  const canAsk = !askOff || x.question !== null;
  return (
    <div className="app plain" style={{ paddingBottom: 110 }}>
      <PageTitle text={s.fromPeople} />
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
              {src ? <img src={src} alt="" /> : <Icon name="tag" size={110} stroke={1.2} />}
            </div>
          ))}
        </div>
        <button
          className="sharebtn over"
          aria-label={w.share}
          onClick={() =>
            void shareCard({ kind: "thing", thingId: id }, x.link, s.sayShare(x.name, etb(x.priceSantim)))
          }
        >
          <Icon name="share" size={19} />
        </button>
      </div>
      {photos.length > 1 && (
        <div className="dots" aria-hidden>
          {photos.map((_, i) => (
            <i key={i} className={i === photo ? "s" : ""} />
          ))}
        </div>
      )}
      <div className="dt">
        <h1>{x.name}</h1>
        <div className="pr">{etb(x.priceSantim)}</div>
        <div className="sl-caps">
          <span className="cap2 ac">{s.conditions[x.condition]}</span>
          {x.talks && <span className="cap2 ok">{s.talks}</span>}
          <span className="cap2 sl-plain">{say(x.kind)}</span>
        </div>
      </div>
      {x.own && <p className="foot">{s.yours}</p>}
      {error && <Notice text={error} error />}
      <div className="g">
        <div className="it tall">
          <div className="tile av sl-who">{initials(x.seller.name)}</div>
          <span>
            {x.seller.name}
            <small className="sub">{[s.person, say(x.area)].join(" · ")}</small>
            <small className="sub">
              {[
                s.idAndPhone,
                x.seller.sold > 0 ? s.soldN(x.seller.sold) : s.hereSince(day(x.seller.since)),
              ].join(" · ")}
            </small>
          </span>
        </div>
      </div>
      {x.description && <p className="desc">{x.description}</p>}
      <div className="sl-safe">
        <b>{s.safe}</b>
        {s.safeSay}
      </div>
      {!x.own && (
        <p className="lead" style={{ textAlign: "center" }}>
          <button
            className="linkb grey"
            onClick={() => nav.go({ name: "marketReport", thing: id, title: x.name })}
          >
            {s.report}
          </button>
        </p>
      )}
      {!x.own && (canAsk || x.hasPhone) && (
        <div className="bar">
          {x.hasPhone &&
            (phone ? (
              <a className="pill grey" href={`tel:${phone}`}>
                {phone}
              </a>
            ) : (
              <button className="pill grey ic" onClick={() => void call()}>
                <Icon name="phone" size={18} /> {s.call}
              </button>
            ))}
          {canAsk && (
            <button
              className="pill blue"
              onClick={() => {
                haptic("medium");
                nav.go(
                  x.question !== null
                    ? { name: "marketQuestion", id: x.question }
                    : {
                        name: "marketAsk",
                        about: {
                          kind: "thing",
                          id,
                          name: x.name,
                          photo: x.photos[0] ?? null,
                          who: x.seller.name,
                        },
                      },
                );
              }}
            >
              {x.question !== null ? s.seeQuestion : s.askSeller}
            </button>
          )}
        </div>
      )}
      {x.own && (
        <div className="bar">
          <button className="pill grey" onClick={() => nav.go({ name: "marketSellOne", id })}>
            {s.change}
          </button>
        </div>
      )}
    </div>
  );
}

/** Two small links on the home page: what people sell, and selling something. */
export function PeopleLinks({ nav }: { nav: Nav }) {
  const s = ts();
  if (useOffFeatures().has("sell_one")) return null;
  return (
    <div className="g">
      <Row
        icon="people"
        colour="#5856d6"
        label={s.fromPeople}
        sub={s.fromPeopleSub}
        onClick={() => nav.go({ name: "marketThings" })}
      />
      <Row icon="tag" colour="#ff9500" label={s.sellOne} onClick={() => nav.go({ name: "marketSell" })} />
    </div>
  );
}
/** Under a search: the same words among what people sell. */
export function PeopleSearchLink({ words, nav }: { words: string; nav: Nav }) {
  const s = ts();
  if (useOffFeatures().has("sell_one")) return null;
  return (
    <div className="g">
      <Row
        icon="people"
        colour="#5856d6"
        label={s.fromPeopleFor(words)}
        onClick={() => nav.go({ name: "marketThings", q: words })}
      />
    </div>
  );
}

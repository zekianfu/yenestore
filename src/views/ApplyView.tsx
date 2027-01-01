import { YeneMark } from "../components/YeneMark";
import { kindName, kindNote, useKinds } from "../lib/kinds";
import { useEffect, useRef, useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import {
  api,
  ApiError,
  type Application,
  type ApplicationFee,
  type ApplyState,
  type Me,
  type PayMethod,
  type SignupRules,
} from "../lib/api";
import { sharePhone } from "../lib/phone";
import { t } from "../lib/i18n";
import { useLoad, when, useOffFeatures } from "../lib/load";
import { uploadPaper } from "../lib/photo";
import { askToMessage, currentLocation, haptic, hapticNotify } from "../lib/telegram";
import { Center, Chev, Failed, Loading, Notice, PageTitle } from "./common";
import { referenceOk } from "../lib/letters";
import { PayForm } from "./BillingViews";
import { etb } from "../lib/money";
import { confirmLeave, useLeaveGuard } from "../lib/leave-guard";
import { Field, PhotoBox } from "./FormParts";

type Step = "welcome" | "business" | "proof" | "fee" | "check";
type Patch = Partial<
  Record<
    keyof Application | "proofKey" | "shopPhotoKey" | "feeMethod" | "feeReference" | "feeReceiptKey",
    unknown
  >
>;

/** +251 9•• ••• ••• as in the pictures: enough to recognise, not enough to copy. */
const maskPhone = (p: string) => `${p.slice(0, 4)} ${p.slice(4, 5)}•• ••• •••`;
const maskTin = (tin: string) => `${tin.slice(0, 2)}•• ••• •••`;

/** The bot's menu for someone with no shop: shop by link, or apply to sell. */
export function HomeView({ nav, isAdmin }: { nav: Nav; isAdmin: boolean }) {
  const w = t();
  return (
    <div className="app">
      <div className="center">
        <div>
          <div className="brand-xl">
            <YeneMark size={88} />
          </div>
          <h1>Yene Store</h1>
          <p>{w.welcomeHome}</p>
          <button
            className="pill blue"
            style={{ marginTop: 22, padding: "0 24px" }}
            onClick={() => nav.go({ name: "apply" })}
          >
            {w.sellOnYene}
          </button>
          {isAdmin && (
            <button
              className="pill grey"
              style={{ marginTop: 10, padding: "0 24px" }}
              onClick={() => nav.go({ name: "adminHome" })}
            >
              {w.adminTitle}
            </button>
          )}
          <button
            className="pill grey"
            style={{ marginTop: 10, padding: "0 24px" }}
            onClick={() => nav.go({ name: "language" })}
          >
            {w.language}
          </button>
        </div>
      </div>
    </div>
  );
}

const DEFAULT_RULES: SignupRules = {
  proof: false,
  tin: false,
  pin: false,
  shopPhoto: false,
  review: false,
  terms: false,
  approval: false,
  reapplyWait: false,
};

async function submitApply(fee: ApplicationFee | null | undefined, agree: boolean) {
  return api<ApplyState>("/apply/submit", {
    body: {
      ...(agree ? { agree: true } : {}),
      ...(fee && fee.dueSantim > 0 ? { feeSantim: fee.dueSantim } : {}),
    },
  });
}

function TermsBox({
  agree,
  setAgree,
}: {
  agree: boolean;
  setAgree: (v: boolean) => void;
}) {
  const w = t();
  return (
    <div className="g">
      <button
        className="it tall"
        aria-pressed={agree}
        onClick={() => {
          haptic();
          setAgree(!agree);
        }}
      >
        <div className={`box${agree ? " on" : ""}`}>
          {agree && <Icon name="check" size={16} stroke={2.6} />}
        </div>
        <span>
          {w.agreeTerms}
          <small className="sub">{w.agreeTermsNote}</small>
        </span>
      </button>
    </div>
  );
}

/** Applying to open a shop (plan section 4.1, picture 4). Saved after every step. */
export function ApplyView({ me, setMe, nav }: { me: Me; setMe: (m: Me) => void; nav: Nav }) {
  const w = t();
  const state = useLoad(() => api<ApplyState>("/apply"), []);
  const [step, setStep] = useState<Step | null>(null);
  const [justApproved, setJustApproved] = useState(false);
  if (state.error && !state.data) return <Failed text={state.error} retry={state.reload} />;
  if (!state.data) return <Loading />;
  const data = state.data;
  const a = data.application;
  const rules = data.rules ?? DEFAULT_RULES;
  const hasProofStep = rules.proof || rules.tin || rules.pin || rules.shopPhoto;
  const hasFeeStep = Boolean(data.fee);
  const hasReviewStep = rules.review;
  const stepsList: Step[] = [
    "business",
    ...(hasProofStep ? (["proof"] as const) : []),
    ...(hasFeeStep ? (["fee"] as const) : []),
    ...(hasReviewStep ? (["check"] as const) : []),
  ];
  const totalSteps = stepsList.length;
  const stepNum = (s: Step) => Math.max(1, stepsList.indexOf(s) + 1);
  const nextAfter = (s: Step): Step | null => {
    const i = stepsList.indexOf(s);
    return i >= 0 && i + 1 < stepsList.length ? stepsList[i + 1]! : null;
  };
  const prevBefore = (s: Step): Step => {
    const i = stepsList.indexOf(s);
    return i > 0 ? stepsList[i - 1]! : "welcome";
  };

  const openNewShop = () => {
    void api<Me>("/me")
      .then(setMe, () => undefined)
      .finally(() =>
        nav.replace(data.approvedCode ? { name: "manageHome", code: data.approvedCode } : { name: "managePick" }),
      );
  };

  // Where they are: a sent or declined application has its own page. An approved screen only shows
  // right after creating the shop in this visit; returning to /apply later starts a fresh sign-up.
  if (a?.status === "submitted") return <SentView a={a} me={me} setMe={setMe} nav={nav} />;
  if (a?.status === "approved" && justApproved)
    return (
      <Center
        ring={{ icon: "check", tone: "green" }}
        title={w.applicationApproved(a.shopName ?? "")}
        text={w.applicationApprovedNote}
        action={{ label: w.openManage, onClick: openNewShop }}
      />
    );
  if (a?.status === "declined" && step === null) {
    const waiting = a.reapplyAfter !== null && new Date(a.reapplyAfter) > new Date();
    return (
      <Center
        ring={{ icon: "alert", tone: "grey" }}
        title={w.applicationDeclined}
        text={[a.decisionNote, waiting ? w.applyAgainFrom(when(a.reapplyAfter!)) : null]
          .filter(Boolean)
          .join("\n\n")}
        action={waiting ? undefined : { label: w.applyAgain, onClick: () => setStep("welcome") }}
      />
    );
  }

  // A declined or old approved one is in the past: a new application starts empty.
  const draft = a && a.status !== "declined" && a.status !== "approved" ? a : null;
  const current: Step = step ?? (draft ? "business" : "welcome");
  const merge = (next: ApplyState) => {
    state.setData({ ...data, ...next });
    if (next.application?.status === "approved") {
      setJustApproved(true);
      void api<Me>("/me").then(setMe, () => undefined);
    }
  };
  const finish = (next: ApplyState) => {
    merge(next);
    setStep(null);
  };
  const reloadFee = () =>
    void api<ApplyState>("/apply").then(
      (next) => {
        merge(next);
        setStep("fee");
      },
      () => undefined,
    );

  if (current === "welcome")
    return <WelcomeStep started={draft !== null} onStart={() => setStep("business")} />;
  if (current === "business")
    return (
      <BusinessStep
        a={draft}
        cities={data.cities ?? []}
        me={me}
        setMe={setMe}
        phoneOk={data.phoneOk}
        rules={rules}
        fee={data.fee ?? null}
        stepN={stepNum("business")}
        steps={totalSteps}
        isLast={nextAfter("business") === null}
        onBack={() => setStep("welcome")}
        onSaved={(next) => {
          merge(next);
          if (next.application?.status === "submitted" || next.application?.status === "approved")
            setStep(null);
          else setStep(nextAfter("business") ?? "business");
        }}
        onFeeChanged={reloadFee}
      />
    );
  if (current === "proof")
    return (
      <ProofStep
        a={draft!}
        rules={rules}
        fee={data.fee ?? null}
        onSaved={merge}
        stepN={stepNum("proof")}
        steps={totalSteps}
        isLast={nextAfter("proof") === null}
        onBack={() => setStep(prevBefore("proof"))}
        onNext={(next) => {
          merge(next);
          if (next.application?.status === "submitted" || next.application?.status === "approved")
            setStep(null);
          else setStep(nextAfter("proof") ?? "check");
        }}
        onFeeChanged={reloadFee}
      />
    );
  if (current === "fee" && data.fee)
    return (
      <FeeStep
        fee={data.fee}
        rules={rules}
        stepN={stepNum("fee")}
        steps={totalSteps}
        isLast={nextAfter("fee") === null}
        onSaved={merge}
        onBack={() => setStep(prevBefore("fee"))}
        onNext={(next) => {
          merge(next);
          if (next.application?.status === "submitted" || next.application?.status === "approved")
            setStep(null);
          else setStep(nextAfter("fee") ?? "check");
        }}
        onFeeChanged={reloadFee}
      />
    );
  return (
    <CheckStep
      a={draft!}
      me={me}
      fee={data.fee ?? null}
      rules={rules}
      missing={data.missing}
      stepN={stepNum("check")}
      steps={totalSteps}
      onEdit={(s) => setStep(s)}
      onBack={() => setStep(prevBefore("check"))}
      onSent={finish}
      onFeeChanged={reloadFee}
    />
  );
}

async function save(patch: Patch): Promise<ApplyState> {
  return api<ApplyState>("/apply", { method: "PUT", body: patch });
}

function StepHead({
  n,
  of = 3,
  title,
  text,
  onBack,
}: {
  n: number;
  of?: number;
  title: string;
  text?: string;
  /** Back to the step before; what was saved there is still filled in. */
  onBack?: () => void;
}) {
  const w = t();
  return (
    <>
      <div className="steps">
        <span className="steps-l">
          {onBack && (
            <button className="step-back" onClick={() => confirmLeave(onBack)}>
              <Icon name="chev" size={13} stroke={2.6} />
              {w.backWord}
            </button>
          )}
          <small>{w.stepOf(n, of)}</small>
        </span>
        <div>
          {Array.from({ length: of }, (_, i) => i + 1).map((i) => (
            <i key={i} className={i <= n ? "on" : ""} />
          ))}
        </div>
      </div>
      <PageTitle text={title} />
      {text && <p className="lead">{text}</p>}
    </>
  );
}

function WelcomeStep({ started, onStart }: { started: boolean; onStart: () => void }) {
  const w = t();
  // Closed sign-ups: someone with a request already started can still see and edit it. The server
  // only lets a draft be sent while sign-ups are on (a request sent back for more always can be).
  const closed = useOffFeatures().has("signups") && !started;
  const gets = [
    { icon: "bag", colour: "#2a78c0", text: w.getOwnShop },
    { icon: "chat", colour: "#32ade6", text: w.getOrdersInChat },
    { icon: "box", colour: "#ff9500", text: w.getAnything },
    { icon: "device", colour: "#8e8e93", text: w.getFromPhone },
  ];
  const how = [w.howApply, w.howCheck, w.howOpen];
  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      <div style={{ padding: "18px 20px 0" }}>
        <div style={{ marginBottom: 14 }}>
          <YeneMark size={56} />
        </div>
        <h1 className="h-big">{w.sellOnTelegram}</h1>
        <p className="lead" style={{ padding: "8px 0 0" }}>
          {w.sellOnTelegramNote}
        </p>
      </div>
      <div className="gl" style={{ marginTop: 16 }}>
        {w.whatYouGet}
      </div>
      <div className="g">
        {gets.map((g) => (
          <div className="it" key={g.text}>
            <div className="tile" style={{ background: g.colour }}>
              <Icon name={g.icon} size={17} />
            </div>
            <span>{g.text}</span>
          </div>
        ))}
      </div>
      <div className="gl">{w.howItWorks}</div>
      <div className="g">
        {how.map((h, i) => (
          <div className="it" key={h}>
            <div className="num">{i + 1}</div>
            <span>{h}</span>
            {i === 0 && <em>{w.aboutTwoMinutes}</em>}
          </div>
        ))}
      </div>
      <div className="bar col">
        <button className="pill blue" disabled={closed} onClick={onStart}>
          {w.applyToOpen}
        </button>
        {closed && <p>{w.signupsClosed}</p>}
      </div>
    </div>
  );
}

/** The shop's link, made from the name while it is typed: "Zeki Car" → yenestore.net/zeki-car. */
function NameLink({ name }: { name: string }) {
  const w = t();
  const [got, setGot] = useState<{ name: string; link: string | null } | null>(null);
  const typed = name.trim();
  useEffect(() => {
    if (typed.length < 2) return;
    let live = true;
    const id = setTimeout(() => {
      api<{ link: string | null }>(`/apply/link?name=${encodeURIComponent(typed)}`)
        .then((r) => live && setGot({ name: typed, link: r.link }))
        // Only a preview: without it the form works as before.
        .catch(() => {});
    }, 350);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [typed]);
  if (typed.length < 2 || !got?.link) return null;
  return (
    <p className="fq-h linkline" style={{ padding: 0 }} aria-live="polite">
      {w.yourLinkWillBe} <b>{got.link.replace(/^https?:\/\//, "")}</b>
    </p>
  );
}

function BusinessStep({
  a,
  cities,
  me,
  setMe,
  phoneOk,
  rules,
  fee,
  stepN,
  steps,
  isLast,
  onSaved,
  onBack,
  onFeeChanged,
}: {
  a: Application | null;
  cities: string[];
  me: Me;
  setMe: (m: Me) => void;
  phoneOk: boolean;
  rules: SignupRules;
  fee: ApplicationFee | null;
  stepN: number;
  steps: number;
  isLast: boolean;
  onSaved: (next: ApplyState) => void;
  onBack: () => void;
  onFeeChanged: () => void;
}) {
  const w = t();
  const [name, setName] = useState(a?.shopName ?? "");
  const [type, setType] = useState(a?.shopType ?? null);
  const kinds = useKinds();
  const [city, setCity] = useState(a?.city ?? "");
  const [area, setArea] = useState(a?.area ?? "");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const closedForDraft = useOffFeatures().has("signups") && (!a || a.status === "draft");
  // Typed but not saved yet: the menu or Back asks first (Continue saves it).
  useLeaveGuard(
    !busy &&
      (name !== (a?.shopName ?? "") ||
        type !== (a?.shopType ?? null) ||
        city !== (a?.city ?? "") ||
        area !== (a?.area ?? "")),
  );
  const [phoneWait, setPhoneWait] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasPhone = phoneOk || Boolean(me.phone && !me.phone.startsWith("+888"));

  const askPhone = async () => {
    haptic();
    setPhoneWait(true);
    try {
      const r = await sharePhone(me);
      if (r && "me" in r) setMe(r.me);
      else if (r) setError(r.error);
    } finally {
      setPhoneWait(false);
    }
  };

  const fieldsReady = name.trim().length >= 2 && type !== null && city !== "" && hasPhone;
  const ready = fieldsReady && (!isLast || !rules.terms || agree) && !(isLast && closedForDraft);
  const next = async () => {
    setBusy(true);
    setError(null);
    haptic("medium");
    try {
      // Telegram asks once, so the answer about the application can reach them.
      if (!me.canMessage && (await askToMessage())) setMe({ ...me, canMessage: true });
      const saved = await save({ shopName: name, shopType: type, city, area: area.trim() || null });
      if (isLast) {
        const sent = await submitApply(saved.fee ?? fee, rules.terms && agree);
        hapticNotify("success");
        onSaved(sent);
      } else {
        onSaved(saved);
      }
    } catch (err) {
      hapticNotify("error");
      setError(err instanceof Error ? err.message : String(err));
      const missing = err instanceof ApiError ? (err.fields?.missing as unknown) : undefined;
      if (
        err instanceof ApiError &&
        err.fields &&
        ("fee" in err.fields || (Array.isArray(missing) && missing.includes("fee")))
      )
        onFeeChanged();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      <StepHead n={stepN} of={steps} title={w.yourBusiness} onBack={onBack} />
      {a?.status === "needs_info" && a.decisionNote && <Notice text={w.weAskedFor(a.decisionNote)} error />}
      {error && <Notice text={error} error />}
      <div className="fqs">
        <Field label={w.shopNameLabel} hint={w.shopNameNote} htmlFor="ap-name">
          <input
            id="ap-name"
            className="fq-in"
            value={name}
            maxLength={40}
            autoComplete="organization"
            onChange={(e) => setName(e.target.value)}
            placeholder={w.shopNameHint}
          />
          <NameLink name={name} />
        </Field>
        {/* Each kind in its own card (owner, 27 Dec: "make the shop list separate, not in one card"). */}
        <div className="fq-kinds" role="group" aria-labelledby="ap-kind-l">
          <div className="gl" id="ap-kind-l">
            {w.whatDoYouSell}
          </div>
          <div className="cards">
            {(kinds ?? [])
              .filter((k) => k.signup || k.key === type)
              .map((ty) => (
                <div className="g" key={ty.key}>
                  <button
                    className="it"
                    aria-pressed={type === ty.key}
                    onClick={() => {
                      haptic();
                      setType(ty.key);
                    }}
                  >
                    <div className="tile" style={{ background: ty.colour }}>
                      <Icon name={ty.icon} size={17} />
                    </div>
                    <span className="tx">
                      <span>{kindName(ty.key, kinds)}</span>
                      {kindNote(ty) && <small>{kindNote(ty)}</small>}
                    </span>
                    {type === ty.key && (
                      <div className="ck">
                        <Icon name="check" size={20} />
                      </div>
                    )}
                  </button>
                </div>
              ))}
          </div>
          {kinds?.some((k) => k.mode === "ask" && k.signup) && <p className="fq-h">{w.askKindsNote}</p>}
        </div>
        <Field label={w.city} htmlFor="ap-city">
          <select
            id="ap-city"
            className={`fq-in${city ? " set" : ""}`}
            value={city}
            onChange={(e) => setCity(e.target.value)}
          >
            <option value="">{w.choose}</option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
        <Field label={w.areaLabel} optional htmlFor="ap-area">
          <input
            id="ap-area"
            className="fq-in"
            value={area}
            maxLength={80}
            onChange={(e) => setArea(e.target.value)}
            placeholder={w.areaHint}
          />
        </Field>
        <Field label={w.phone} hint={hasPhone ? undefined : w.sharePhoneNote}>
          {hasPhone && me.phone ? (
            <div className="fq-in fq-done">
              <span>{maskPhone(me.phone)}</span>
              <b className="good">
                <Icon name="check" size={16} stroke={2.6} /> {w.shared}
              </b>
            </div>
          ) : (
            <button className="fq-in fq-act" disabled={phoneWait} onClick={() => void askPhone()}>
              <Icon name="phone" size={18} />
              <span>{phoneWait ? w.loading : w.sharePhoneButton}</span>
            </button>
          )}
        </Field>
      </div>
      {isLast && rules.terms && <TermsBox agree={agree} setAgree={setAgree} />}
      <div className="bar col">
        <button className="pill blue" disabled={!ready || busy} onClick={() => void next()}>
          {busy ? w.loading : isLast ? (rules.approval || fee ? w.sendApplication : w.createShop) : w.continue}
        </button>
        {/* The button is pale: say what is still needed, the first thing first. */}
        {!busy && !ready && (
          <p>
            {isLast && closedForDraft
              ? w.signupsClosed
              : name.trim().length < 2
                ? w.needShopName
                : type === null
                  ? w.needType
                  : city === ""
                    ? w.needCity
                    : !hasPhone
                      ? w.needPhoneApply
                      : w.needAgreeTerms}
          </p>
        )}
      </div>
    </div>
  );
}

function ProofStep({
  a,
  rules,
  fee,
  stepN,
  steps,
  isLast,
  onSaved,
  onNext,
  onBack,
  onFeeChanged,
}: {
  a: Application;
  rules: SignupRules;
  fee: ApplicationFee | null;
  stepN: number;
  steps: number;
  isLast: boolean;
  onSaved: (next: ApplyState) => void;
  onNext: (next: ApplyState) => void;
  onBack: () => void;
  onFeeChanged: () => void;
}) {
  const w = t();
  const [proof, setProof] = useState<"licence" | "id">(a.proof ?? "licence");
  const [tin, setTin] = useState(a.tin ?? "");
  const [agree, setAgree] = useState(false);
  const sentTin = useRef<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const proofFile = useRef<HTMLInputElement>(null);
  const shopFile = useRef<HTMLInputElement>(null);

  const run = async (what: string, job: () => Promise<ApplyState>) => {
    setBusy(what);
    setError(null);
    try {
      const next = await job();
      onSaved(next);
      hapticNotify("success");
      return next;
    } catch (err) {
      hapticNotify("error");
      setError(err instanceof Error ? err.message : String(err));
      const missing = err instanceof ApiError ? (err.fields?.missing as unknown) : undefined;
      if (
        err instanceof ApiError &&
        err.fields &&
        ("fee" in err.fields || (Array.isArray(missing) && missing.includes("fee")))
      )
        onFeeChanged();
      return null;
    } finally {
      setBusy(null);
    }
  };
  const pickProof = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    await run("proof", async () => {
      // The kind is saved first: the upload is only allowed for the kind chosen.
      if (a.proof !== proof) await save({ proof });
      const up = await uploadPaper(proof, f);
      setPreviews((p) => ({ ...p, proof: up.preview }));
      return save({ proof, proofKey: up.key });
    });
  };
  const pickShop = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    await run("shop", async () => {
      const up = await uploadPaper("shop", f);
      setPreviews((p) => ({ ...p, shop: up.preview }));
      return save({ shopPhotoKey: up.key });
    });
  };
  const pin = async () => {
    haptic();
    await run("pin", async () => {
      const loc = await currentLocation();
      if (!loc) throw new ApiError(0, "location", w.locationRefused);
      return save({ lat: loc.lat, lng: loc.lng });
    });
  };
  const unpin = async () => {
    haptic();
    await run("unpin", () => save({ lat: null, lng: null }));
  };
  // Switching starts that photo again, so a photo already added is only dropped after a yes.
  const [askSwitch, setAskSwitch] = useState<"licence" | "id" | null>(null);
  const off = useOffFeatures();
  const noLicenceOff = off.has("no_licence");
  const closedForDraft = off.has("signups") && a.status === "draft";
  const idPaused = rules.proof && !closedForDraft && noLicenceOff && a.proof === "id" && a.status === "draft";
  const switchProof = (p: "licence" | "id", sure = false) => {
    if (p === proof) return;
    haptic();
    if (a.hasProof && a.proof === proof && !sure) return setAskSwitch(p);
    setAskSwitch(null);
    setProof(p);
    setPreviews((x) => ({ ...x, proof: "" }));
    void run("switch", () => save({ proof: p }));
  };

  const tinClean = tin.replace(/\s/g, "");
  const tinRequired = rules.proof && rules.tin && proof === "licence";
  const tinOk = !rules.tin
    ? true
    : tinRequired
      ? /^\d{10}$/.test(tinClean)
      : tinClean === "" || /^\d{10}$/.test(tinClean);
  // A TIN that isn't saved yet (it saves when it's complete) would be lost by Back. One whose quiet
  // save has started (Back takes the focus first) is not; uploads and the pin don't count.
  useLeaveGuard(rules.tin && busy !== "next" && tinClean !== (a.tin ?? ""), () => sentTin.current !== tinClean);
  const hasProof = !rules.proof || (a.proof === proof && a.hasProof);
  const pinned = a.lat !== null && a.lng !== null;
  const ready =
    hasProof &&
    tinOk &&
    busy === null &&
    (!isLast || !rules.terms || agree) &&
    !(isLast && (closedForDraft || idPaused));

  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      <StepHead n={stepN} of={steps} title={w.showItIsReal} text={w.showItIsRealNote} onBack={onBack} />
      {error && <Notice text={error} error />}
      <div className="fqs">
        {rules.proof && (
          <>
            <Field label={w.whichPaper}>
              <div className="seg fq-seg">
                <button className={proof === "licence" ? "s" : ""} onClick={() => switchProof("licence")}>
                  {w.tradeLicence}
                </button>
                {/* Sellers without a licence can be switched off; one already on that path keeps it. */}
                {(proof === "id" || !noLicenceOff) && (
                  <button className={proof === "id" ? "s" : ""} onClick={() => switchProof("id")}>
                    {w.noLicence}
                  </button>
                )}
              </div>
            </Field>
            {noLicenceOff && proof === "id" && a.status !== "needs_info" && (
              <Notice text={w.noLicencePaused} />
            )}
            {askSwitch && (
              <div className="g">
                <div className="it tall">
                  <span>
                    {w.switchProofTitle}
                    <small className="sub">{w.switchProofNote}</small>
                  </span>
                </div>
                <div className="it">
                  <button className="lnk" style={{ paddingLeft: 0 }} onClick={() => setAskSwitch(null)}>
                    {w.keepOnTeam}
                  </button>
                  <button
                    className="lnk red"
                    style={{ marginLeft: "auto" }}
                    onClick={() => switchProof(askSwitch, true)}
                  >
                    {w.switchProofYes}
                  </button>
                </div>
              </div>
            )}
            <Field
              label={proof === "licence" ? w.licencePhoto : w.idPhoto}
              hint={proof === "id" ? w.idPhotoNote : undefined}
              htmlFor="ap-proof"
            >
              <PhotoBox
                id="ap-proof"
                preview={previews.proof}
                added={a.proof === proof && a.hasProof}
                busy={busy === "proof"}
                disabled={busy !== null}
                onPick={() => proofFile.current?.click()}
              />
            </Field>
          </>
        )}
        {rules.tin && (
          <Field label={w.tin} optional={!tinRequired} hint={w.tinHint} htmlFor="ap-tin">
            <input
              id="ap-tin"
              className="fq-in"
              value={tin}
              inputMode="numeric"
              maxLength={12}
              onChange={(e) => setTin(e.target.value)}
              onBlur={() => {
                // Saved quietly: the buttons stay ready, so the tap that left the field still counts.
                // Continue saves it again, and shows any problem then.
                if (tinOk && tinClean !== (a.tin ?? "")) {
                  sentTin.current = tinClean;
                  void save({ tin: tinClean || null }).then(onSaved, () => {
                    sentTin.current = null;
                  });
                }
              }}
              placeholder="0012345678"
            />
          </Field>
        )}
        {rules.pin && (
          <Field
            label={w.shopLocation}
            optional
            hint={pinned ? w.pinnedHere(a.lat!.toFixed(4), a.lng!.toFixed(4)) : w.pinNote}
          >
            {pinned ? (
              <div className="fq-in fq-done">
                <span>{w.pinned}</span>
                <button className="lnk red" disabled={busy !== null} onClick={() => void unpin()}>
                  {busy === "unpin" ? w.loading : w.remove}
                </button>
              </div>
            ) : (
              <button className="fq-in fq-act" disabled={busy !== null} onClick={() => void pin()}>
                <Icon name="pin" size={18} />
                <span>{busy === "pin" ? w.loading : w.pinShop}</span>
              </button>
            )}
          </Field>
        )}
        {rules.shopPhoto && (
          <Field label={w.shopPhoto} optional htmlFor="ap-shop-photo">
            <PhotoBox
              id="ap-shop-photo"
              preview={previews.shop}
              added={a.hasShopPhoto}
              busy={busy === "shop"}
              disabled={busy !== null}
              onPick={() => shopFile.current?.click()}
            />
          </Field>
        )}
        {(rules.proof || rules.shopPhoto) && <p className="fq-h fq-foot">{w.papersPrivate}</p>}
      </div>
      {isLast && rules.terms && <TermsBox agree={agree} setAgree={setAgree} />}
      <input
        ref={proofFile}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          void pickProof(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={shopFile}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          void pickShop(e.target.files);
          e.target.value = "";
        }}
      />
      <div className="bar col">
        <button
          className="pill blue"
          disabled={!ready}
          onClick={() =>
            void run("next", async () => {
              const saved = rules.tin ? await save({ tin: tinClean || null }) : await save({});
              if (isLast) return submitApply(saved.fee ?? fee, rules.terms && agree);
              return saved;
            }).then((n) => n && onNext(n))
          }
        >
          {busy === "next"
            ? w.loading
            : isLast
              ? rules.approval || fee
                ? w.sendApplication
                : w.createShop
              : w.continue}
        </button>
        {busy === null && !ready && (
          <p>
            {isLast && closedForDraft
              ? w.signupsClosed
              : isLast && idPaused
                ? w.noLicencePaused
                : !hasProof
                  ? proof === "licence"
                    ? w.needLicencePhoto
                    : w.needIdPhoto
                  : !tinOk
                    ? w.needTin
                    : w.needAgreeTerms}
          </p>
        )}
      </div>
    </div>
  );
}

/** Paywall: the opening fee, paid by Telebirr or bank, with its transaction number and receipt. */
function FeeStep({
  fee,
  rules,
  stepN,
  steps,
  isLast,
  onSaved,
  onNext,
  onBack,
  onFeeChanged,
}: {
  fee: ApplicationFee;
  rules: SignupRules;
  stepN: number;
  steps: number;
  isLast: boolean;
  onSaved: (next: ApplyState) => void;
  onNext: (next: ApplyState) => void;
  onBack: () => void;
  onFeeChanged: () => void;
}) {
  const w = t();
  const [method, setMethod] = useState<PayMethod | null>(fee.method ?? fee.methods[0] ?? null);
  const [reference, setReference] = useState(fee.reference ?? "");
  const [agree, setAgree] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (what: string, job: () => Promise<ApplyState>) => {
    setBusy(what);
    setError(null);
    try {
      const next = await job();
      onSaved(next);
      return next;
    } catch (err) {
      hapticNotify("error");
      setError(err instanceof Error ? err.message : String(err));
      const missing = err instanceof ApiError ? (err.fields?.missing as unknown) : undefined;
      if (
        err instanceof ApiError &&
        err.fields &&
        ("fee" in err.fields || (Array.isArray(missing) && missing.includes("fee")))
      )
        onFeeChanged();
      return null;
    } finally {
      setBusy(null);
    }
  };
  const pick = (f: File) =>
    void run("receipt", async () => {
      const up = await uploadPaper("receipt", f);
      setPreview(up.preview);
      const next = await save({ feeMethod: method, feeReceiptKey: up.key });
      hapticNotify("success");
      return next;
    });
  const next = () =>
    void run("next", async () => {
      const saved = await save({ feeMethod: method, feeReference: reference.trim() || null });
      if (isLast) return submitApply(saved.fee ?? fee, rules.terms && agree);
      return saved;
    }).then((s) => s && onNext(s));
  const ready =
    method !== null &&
    referenceOk(reference) &&
    fee.hasReceipt &&
    busy === null &&
    (!isLast || !rules.terms || agree);
  // The method and number are saved with Continue: Back would lose them.
  useLeaveGuard(
    busy === null &&
      (reference.trim() !== (fee.reference ?? "") || method !== (fee.method ?? fee.methods[0] ?? null)),
  );

  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      <StepHead n={stepN} of={steps} title={w.payOpeningFee} text={w.payOpeningFeeNote} onBack={onBack} />
      {error && <Notice text={error} error />}
      <PayForm
        amountSantim={fee.dueSantim}
        methods={fee.methods}
        payTo={fee.payTo}
        method={method}
        onMethod={setMethod}
        reference={reference}
        onReference={setReference}
        hasReceipt={fee.hasReceipt}
        preview={preview}
        uploading={busy === "receipt"}
        onPickReceipt={pick}
      />
      {isLast && rules.terms && <TermsBox agree={agree} setAgree={setAgree} />}
      <div className="bar col">
        <button className="pill blue" disabled={!ready} onClick={next}>
          {busy === "next" ? w.loading : isLast ? w.sendApplication : w.continue}
        </button>
        {busy === null && !ready && (
          <p>
            {method === null
              ? w.needMethod
              : !referenceOk(reference)
                ? w.needReference
                : !fee.hasReceipt
                  ? w.needReceipt
                  : w.needAgreeTerms}
          </p>
        )}
      </div>
    </div>
  );
}

function CheckStep({
  a,
  me,
  fee,
  rules,
  missing,
  stepN,
  steps,
  onEdit,
  onSent,
  onBack,
  onFeeChanged,
}: {
  a: Application;
  me: Me;
  fee: ApplicationFee | null;
  rules: SignupRules;
  missing: string[];
  stepN: number;
  steps: number;
  onEdit: (s: Step) => void;
  onSent: (next: ApplyState) => void;
  onBack: () => void;
  /** The opening fee changed since it was shown: reload it and go back to the payment step. */
  onFeeChanged: () => void;
}) {
  const w = t();
  const kinds = useKinds();
  // A draft can't be sent while sign-ups are closed (one sent back for more can), nor with only an
  // ID photo while sellers without a licence are paused: the server refuses both.
  const off = useOffFeatures();
  const closedForDraft = off.has("signups") && a.status === "draft";
  const idPaused = rules.proof && !closedForDraft && off.has("no_licence") && a.proof === "id" && a.status === "draft";
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const showProofGroup = rules.proof || rules.tin || rules.pin || rules.shopPhoto;
  const send = async () => {
    setBusy(true);
    setError(null);
    haptic("medium");
    try {
      // The fee shown is sent too: if Yene Store changed it meanwhile, the server refuses and the
      // applicant sees the new amount on the payment step.
      onSent(await submitApply(fee, rules.terms && agree));
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
      // The fee changed, or a fee became due after this page loaded ("missing: fee"): show it.
      const missing = err instanceof ApiError ? (err.fields?.missing as unknown) : undefined;
      if (
        err instanceof ApiError &&
        err.fields &&
        ("fee" in err.fields || (Array.isArray(missing) && missing.includes("fee")))
      )
        onFeeChanged();
    }
  };
  const row = (label: string, value: string, s: Step) => (
    <button className="it kv" onClick={() => onEdit(s)}>
      <span>{label}</span>
      <em>{value}</em>
      <Chev />
    </button>
  );
  return (
    <div className="app" style={{ paddingBottom: 150 }}>
      <StepHead n={stepN} of={steps} title={w.checkAndSend} onBack={onBack} />
      {error && <Notice text={error} error />}
      {missing.length > 0 && <Notice text={w.stillMissing} error />}
      <div className="g nt">
        {row(w.shopNameLabel, a.shopName ?? "—", "business")}
        {row(w.sells, a.shopType ? kindName(a.shopType, kinds) : "—", "business")}
        {row(w.city, a.city ?? "—", "business")}
        {a.area && row(w.areaLabel, a.area, "business")}
        {row(w.phone, me.phone ? maskPhone(me.phone) : "—", "business")}
      </div>
      {showProofGroup && (
        <div className="g nt">
          {rules.proof &&
            row(a.proof === "id" ? w.idPhoto : w.licencePhoto, a.hasProof ? w.addedPaper : "—", "proof")}
          {rules.tin && a.tin && row(w.tin, maskTin(a.tin), "proof")}
          {rules.pin && row(w.shopLocation, a.lat !== null ? w.pinned : w.notAdded, "proof")}
          {rules.shopPhoto && row(w.shopPhoto, a.hasShopPhoto ? w.addedPaper : w.notAdded, "proof")}
        </div>
      )}
      {fee && (
        <div className="g nt">
          {row(w.feeLabel, fee.hasReceipt && fee.reference ? w.feePaid(etb(fee.dueSantim)) : "—", "fee")}
        </div>
      )}
      {rules.terms && <TermsBox agree={agree} setAgree={setAgree} />}
      <div className="bar col">
        <button
          className="pill blue"
          disabled={(rules.terms && !agree) || busy || missing.length > 0 || closedForDraft || idPaused}
          onClick={() => void send()}
        >
          {busy ? w.loading : rules.approval || fee ? w.sendApplication : w.createShop}
        </button>
        {closedForDraft && <p>{w.signupsClosed}</p>}
        {idPaused && <p>{w.noLicencePaused}</p>}
      </div>
    </div>
  );
}

function SentView({ a, me, setMe, nav }: { a: Application; me: Me; setMe: (m: Me) => void; nav: Nav }) {
  const w = t();
  const steps = [
    { label: w.status_sent, at: a.submittedAt ? when(a.submittedAt) : "", state: "past" },
    { label: w.beingChecked, at: "", state: "now" },
    { label: w.approved, at: "", state: "" },
    { label: w.setUpYourShop, at: "", state: "" },
    { label: w.openToBuyers, at: "", state: "" },
  ];
  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      <div className="done">
        <div className="ring wait">
          <Icon name="clock" size={30} stroke={2.2} />
        </div>
        <h1>{w.applicationSent}</h1>
        <p>{w.applicationSentNote(a.shopName ?? "")}</p>
      </div>
      <div className="g tl">
        {steps.map((s) => (
          <div key={s.label} className={`it${s.state ? " on" : ""}`}>
            <div className={`dot ${s.state}`}>
              <i />
            </div>
            <span>{s.label}</span>
            <em>{s.at}</em>
          </div>
        ))}
      </div>
      <div className="g">
        <button
          className="it"
          disabled={me.canMessage}
          onClick={() => void askToMessage().then((ok) => ok && setMe({ ...me, canMessage: true }))}
        >
          <div className="tile" style={{ background: "#32ade6" }}>
            <Icon name="chat" size={17} />
          </div>
          <span>{w.updatesInChat}</span>
          <em className={me.canMessage ? "good" : ""}>{me.canMessage ? w.on : w.turnOn}</em>
        </button>
      </div>
      <div className="bar col">
        <button className="pill grey" onClick={() => nav.replace({ name: "home" })}>
          {w.done}
        </button>
      </div>
    </div>
  );
}

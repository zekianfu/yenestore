import { PAID_TOOLS } from "../lib/auctions";
import { ta } from "../lib/i18n-auctions";
import { tdp } from "../lib/i18n-deposit";
import { useRef, useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import {
  api,
  ApiError,
  type AdminShopBilling,
  type BillingPage,
  type Coverage,
  type Me,
  type PaymentDetail,
  type PaymentList,
  type PaymentStatus,
  type PaymentTab,
  type PayMethod,
  type PayTo,
  type Plan,
  type ShopBillingPage,
} from "../lib/api";
import { dateLocale, t } from "../lib/i18n";
import { tc } from "../lib/i18n-channels";
import { tw } from "../lib/i18n-find-team";
import { tp } from "../lib/i18n-page";
import { ts } from "../lib/i18n-sell";
import { useLoad, when } from "../lib/load";
import { amount, etb } from "../lib/money";
import { uploadReceipt } from "../lib/photo";
import { copyText, telebirrStoreLink } from "../lib/telebirr";
import { haptic, hapticNotify, openExternal } from "../lib/telegram";
import { Center, Chev, Failed, Loading, Notice, PageTitle, NeedLetters } from "./common";
import { tds } from "../lib/i18n-deals";
import { letters, referenceOk } from "../lib/letters";
import { Field, PhotoBox } from "./FormParts";

/**
 * The paywall (PAYWALL_PLAN.md). Owners pay by Telebirr or bank and send the transaction number
 * with a photo of the receipt; Yene Store's staff check it and confirm. No money passes through
 * the app. The super admin switches paying on or off and sets the fee, plans and accounts.
 */

const errorText = (err: unknown) =>
  err instanceof ApiError || err instanceof Error ? err.message : String(err);
const STATUS_CHIP: Record<PaymentStatus, string> = {
  waiting: "wa",
  confirmed: "ok",
  rejected: "no",
  to_refund: "ac",
  refunded: "no",
};
/** Typed birr ("1,500" or "1500.50") to santim, or null when it isn't a number. */
const toSantim = (s: string): number | null => {
  const v = s.replace(/[,\s]/g, "");
  if (v === "") return 0;
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(v)) return null;
  return Math.round(Number(v) * 100);
};
const birr = (santim: number) => (santim ? String(santim / 100) : "");
const dayOnly = (iso: string) =>
  new Date(iso).toLocaleDateString(dateLocale(), { day: "numeric", month: "short", year: "numeric" });

export function Toggle({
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

/** One line for where a shop stands: free, paid until, in its grace days, or ended. */
function coverageText(c: Coverage, freeForever = false): { text: string; bad: boolean } {
  const w = t();
  if (freeForever) return { text: w.freeForLife, bad: false };
  if (c.state === "free_forever") return { text: w.freeForLife, bad: false };
  if (c.state === "off") return { text: w.paywallOffShort, bad: false };
  if (!("endsAt" in c)) return { text: w.startsWhenOpen, bad: false };
  const end = dayOnly(c.endsAt);
  if (c.state === "active")
    return {
      text: c.by === "paid" ? w.paidUntil(end) : c.by === "free" ? w.freeUntil(end) : w.trialUntil(end),
      bad: false,
    };
  if (c.state === "grace") return { text: w.endedPayBy(end, dayOnly(c.graceEndsAt)), bad: true };
  return { text: w.planEnded(end), bad: true };
}

function planLimitsText(p: Plan): string {
  const w = t();
  return [
    p.maxProducts ? w.nProducts(p.maxProducts) : w.anyProducts,
    p.maxTeam ? w.nTeam(p.maxTeam) : w.anyTeam,
    p.followerReach !== null ? w.nFollowersLimit(p.followerReach) : null,
    p.hideOtherShops ? w.hidesOtherShops : null,
    p.ownerTools ? tp().toolsFeature : null,
    p.channelPosts ? tc().planFeature : null,
    p.searchWords ? tw().planFeature : null,
    ...PAID_TOOLS.map((k) => (p.tools.includes(k) ? ta().tool[k] : null)),
  ]
    .filter(Boolean)
    .join(" · ");
}

// ── Paying: the same form for the opening fee and a plan ──────

/** Where to pay, the transaction number, and the receipt photo. */
export function PayForm({
  amountSantim,
  methods,
  payTo,
  method,
  onMethod,
  reference,
  onReference,
  onReferenceDone,
  hasReceipt,
  preview,
  uploading,
  onPickReceipt,
}: {
  amountSantim: number;
  methods: PayMethod[];
  payTo: PayTo;
  method: PayMethod | null;
  onMethod: (m: PayMethod) => void;
  reference: string;
  onReference: (v: string) => void;
  onReferenceDone?: () => void;
  hasReceipt: boolean;
  preview: string | null;
  uploading: boolean;
  onPickReceipt: (f: File) => void;
}) {
  const w = t();
  const file = useRef<HTMLInputElement>(null);
  const m = method ?? methods[0] ?? null;
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  // Copies Yene Store's number, then opens Telebirr's store page ("Open" there starts Telebirr).
  const store = telebirrStoreLink(navigator.userAgent);
  const copyAndOpen = async () => {
    haptic();
    const ok = await copyText(payTo.telebirrNumber ?? "");
    setCopied(ok ? "yes" : "no");
    if (!ok) return; // stay, so "Couldn't copy" can be read
    hapticNotify("success");
    if (store) openExternal(store);
  };
  return (
    <>
      <div className="g nt lvs">
        <div className="it kv">
          <span>{w.toPay}</span>
          <em>
            <b>{etb(amountSantim)}</b>
          </em>
        </div>
      </div>
      {methods.length > 1 && (
        <Field label={w.howToPay}>
          <div className="seg fq-seg">
            {methods.map((x) => (
              <button
                key={x}
                className={m === x ? "s" : ""}
                onClick={() => {
                  haptic();
                  onMethod(x);
                }}
              >
                {w.payMethod[x]}
              </button>
            ))}
          </div>
        </Field>
      )}
      <div className="gl">{m ? w.payInto(w.payMethod[m]) : w.howToPay}</div>
      <div className="g nt lvs">
        {m === "telebirr" && (
          <>
            <div className="it kv">
              <span>{w.phoneNumberShort}</span>
              <em style={{ userSelect: "all" }}>{payTo.telebirrNumber}</em>
            </div>
            <div className="it kv">
              <span>{w.accountName}</span>
              <em>{payTo.telebirrName}</em>
            </div>
          </>
        )}
        {m === "bank" && (
          <>
            <div className="it kv">
              <span>{w.bankName}</span>
              <em>{payTo.bankName}</em>
            </div>
            <div className="it kv">
              <span>{w.accountNumber}</span>
              <em style={{ userSelect: "all" }}>{payTo.bankAccount}</em>
            </div>
            <div className="it kv">
              <span>{w.accountName}</span>
              <em>{payTo.bankAccountName}</em>
            </div>
          </>
        )}
      </div>
      {m === "telebirr" && payTo.telebirrNumber && (
        <div className="fq">
          <button className="fq-in fq-act" onClick={() => void copyAndOpen()}>
            <Icon name="phone" size={18} />
            <span>{store ? w.copyOpenTelebirr : w.copyNumber}</span>
          </button>
        </div>
      )}
      {m === "telebirr" && copied && (
        <p className="gl" style={{ marginTop: -10, marginBottom: 14 }}>
          {copied === "no"
            ? w.telebirrNotCopied
            : store
              ? w.telebirrCopied(etb(amountSantim))
              : w.telebirrCopiedHere(etb(amountSantim))}
        </p>
      )}
      <p className="gl" style={{ marginTop: -10, marginBottom: 14 }}>
        {w.payThenSend}
      </p>
      <div className="fqs fq-tight">
        <Field label={w.transactionNumber} htmlFor="pay-ref">
          <input
            id="pay-ref"
            className="fq-in"
            value={reference}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            maxLength={40}
            placeholder={w.transactionHint}
            onChange={(e) => onReference(e.target.value)}
            onBlur={onReferenceDone}
          />
        </Field>
        <Field label={w.receiptPhoto} hint={w.receiptPhotoNote} htmlFor="pay-receipt">
          <PhotoBox
            id="pay-receipt"
            preview={preview ?? undefined}
            added={hasReceipt}
            busy={uploading}
            disabled={uploading}
            onPick={() => file.current?.click()}
          />
        </Field>
        <p className="fq-h fq-foot">{w.receiptPrivate}</p>
      </div>
      <input
        ref={file}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onPickReceipt(f);
          e.target.value = "";
        }}
      />
    </>
  );
}

// ── The owner ────────────────────────────────────────────────

export function ManageBillingView({ code, nav }: { code: string; nav: Nav }) {
  const w = t();
  const page = useLoad(() => api<ShopBillingPage>(`/manage/${code}/billing`), [code]);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const b = page.data;
  if (!b) return <Loading />;
  if (!b.enabled)
    return <Center ring={{ icon: "check", tone: "green" }} title={w.freeNowTitle} text={w.freeNowNote} />;
  const cov = coverageText(b.coverage, b.freeForever);
  const waiting = b.payments?.filter((p) => p.status === "waiting").length ?? 0;
  return (
    <div className="app" style={{ paddingBottom: b.canPay ? 120 : 40 }}>
      <PageTitle text={w.planAndPayments} />
      <div className="g nt lvs">
        <div className="it kv">
          <span>{w.planWord}</span>
          <em>{b.plan?.name ?? w.noPlanYet}</em>
        </div>
        <div className="it kv">
          <span>{w.statusWord}</span>
          <em className={cov.bad ? "red" : ""}>{cov.text}</em>
        </div>
        {b.plan && (
          <div className="it kv">
            <span>{w.includes}</span>
            <em>{planLimitsText(b.plan)}</em>
          </div>
        )}
      </div>
      {/* Normal news, not an error: a grey line under the status, as iPhone Settings notes are. */}
      {waiting > 0 && (
        <p className="gl" style={{ marginTop: -10, marginBottom: 14 }}>
          {w.paymentsWaiting(waiting)}
        </p>
      )}
      {b.plans && b.plans.length > 0 && !b.freeForever && (
        <>
          <div className="gl">{w.plansOffered}</div>
          <div className="g">
            {b.plans.map((p) => (
              <div className="it tall" key={p.id}>
                <span>
                  {p.name}
                  <small className="sub">{planLimitsText(p)}</small>
                </span>
                <em>{w.perMonth(etb(p.monthlySantim))}</em>
              </div>
            ))}
          </div>
        </>
      )}
      {b.payments && b.payments.length > 0 && (
        <>
          <div className="gl">{w.paymentsWord}</div>
          <div className="g">
            {b.payments.map((p) => (
              <div className="it tall" key={p.id}>
                <span>
                  {[p.planName, p.months ? w.nMonths(p.months) : null].filter(Boolean).join(" · ")}
                  <small className="sub">
                    {[
                      when(p.createdAt),
                      p.reference,
                      p.status === "rejected" || p.status === "to_refund" || p.status === "refunded"
                        ? p.note
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
                <em>
                  {etb(p.amountSantim)}
                  <span className={`cp ${STATUS_CHIP[p.status]}`} style={{ marginLeft: 8 }}>
                    {w.paymentStatus[p.status]}
                  </span>
                </em>
              </div>
            ))}
          </div>
        </>
      )}
      {!b.canPay && b.payTo === undefined && <p className="gl">{w.onlyOwnerPays}</p>}
      {b.canPay && (
        <div className="bar col">
          <button className="pill blue" onClick={() => nav.go({ name: "managePay", code })}>
            {w.payForPlan}
          </button>
        </div>
      )}
    </div>
  );
}

const MONTHS = [1, 3, 6, 12] as const;

export function ManagePayView({ code, nav }: { code: string; nav: Nav }) {
  const w = t();
  const page = useLoad(() => api<ShopBillingPage>(`/manage/${code}/billing`), [code]);
  const [planId, setPlanId] = useState<number | null>(null);
  const [months, setMonths] = useState<number>(1);
  const [method, setMethod] = useState<PayMethod | null>(null);
  const [reference, setReference] = useState("");
  const [receipt, setReceipt] = useState<{ key: string; preview: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const b = page.data;
  if (!b) return <Loading />;
  if (sent)
    return (
      <Center
        ring={{ icon: "clock", tone: "grey" }}
        title={w.paymentSentTitle}
        text={w.paymentSentNote}
        action={{ label: w.done, onClick: () => nav.back() }}
      />
    );
  if (!b.canPay || !b.plans?.length || !b.methods?.length || !b.payTo)
    return <Center ring={{ icon: "alert", tone: "grey" }} title={w.cantPayNow} text={w.cantPayNowNote} />;

  const plan = b.plans.find((p) => p.id === (planId ?? b.plan?.id)) ?? b.plans[0]!;
  const price = plan.prices.find((p) => p.months === months)?.amountSantim ?? 0;
  const ready = referenceOk(reference) && receipt !== null && !uploading && !busy && price > 0;

  const pick = async (f: File) => {
    setUploading(true);
    setError(null);
    try {
      setReceipt(await uploadReceipt(code, f));
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setUploading(false);
    }
  };
  const send = async () => {
    setBusy(true);
    setError(null);
    haptic("medium");
    try {
      await api(`/manage/${code}/billing/payments`, {
        body: {
          planId: plan.id,
          months,
          method: method ?? b.methods![0],
          reference: reference.trim(),
          receiptKey: receipt!.key,
          amountSantim: price,
        },
      });
      hapticNotify("success");
      setSent(true);
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
      setBusy(false);
      // The price changed meanwhile: load the new one, so the page shows (and sends) it.
      if (err instanceof ApiError && err.fields && "amount" in err.fields) page.reload();
    }
  };

  return (
    <div className="app" style={{ paddingBottom: 130 }}>
      <PageTitle text={w.payForPlan} />
      {error && <Notice text={error} error />}
      <div className="gl">{w.planWord}</div>
      <div className="g">
        {b.plans.map((p) => (
          <button
            key={p.id}
            className="it tall"
            aria-pressed={p.id === plan.id}
            onClick={() => {
              haptic();
              setPlanId(p.id);
            }}
          >
            <span>
              {p.name}
              <small className="sub">{planLimitsText(p)}</small>
            </span>
            <em>{w.perMonth(etb(p.monthlySantim))}</em>
            {p.id === plan.id ? <Icon name="check" size={18} stroke={2.4} /> : <i style={{ width: 18 }} />}
          </button>
        ))}
      </div>
      <div className="gl">{w.forHowLong}</div>
      <div className="seg" style={{ margin: "0 16px 14px" }}>
        {MONTHS.map((m) => (
          <button
            key={m}
            className={months === m ? "s" : ""}
            onClick={() => {
              haptic();
              setMonths(m);
            }}
          >
            {w.monthsShort(m)}
          </button>
        ))}
      </div>
      {months === 12 && plan.yearlySantim > 0 && plan.yearlySantim < plan.monthlySantim * 12 && (
        <p className="gl" style={{ marginTop: -6 }}>
          {w.yearSaves(etb(plan.monthlySantim * 12 - plan.yearlySantim))}
        </p>
      )}
      <PayForm
        amountSantim={price}
        methods={b.methods}
        payTo={b.payTo}
        method={method}
        onMethod={setMethod}
        reference={reference}
        onReference={setReference}
        hasReceipt={receipt !== null}
        preview={receipt?.preview ?? null}
        uploading={uploading}
        onPickReceipt={(f) => void pick(f)}
      />
      <div className="bar col">
        <button className="pill blue" disabled={!ready} onClick={() => void send()}>
          {busy ? w.loading : w.sendPayment(etb(price))}
        </button>
        {!busy && !uploading && !ready && price > 0 && (
          <p>{!referenceOk(reference) ? w.needReference : w.needReceipt}</p>
        )}
      </div>
    </div>
  );
}

// ── The super admin: paying on or off, fee, accounts and plans ─

export function AdminBillingView({ nav }: { nav: Nav }) {
  const w = t();
  const page = useLoad(() => api<BillingPage>("/admin/billing"), []);
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [asking, setAsking] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const d = page.data;
  if (!d) return <Loading />;
  const s = d.settings;
  const base: Record<string, string> = {
    fee: birr(s.openingFeeSantim),
    freeMonths: String(s.freeMonths),
    graceDays: String(s.graceDays),
    freeFollowerReach: s.freeFollowerReach === null ? "" : String(s.freeFollowerReach),
    telebirrNumber: s.payTo.telebirrNumber ?? "",
    telebirrName: s.payTo.telebirrName ?? "",
    bankName: s.payTo.bankName ?? "",
    bankAccount: s.payTo.bankAccount ?? "",
    bankAccountName: s.payTo.bankAccountName ?? "",
  };
  const f = form ?? base;
  const set = (k: string, v: string) => {
    setSaved(false);
    setForm({ ...f, [k]: v });
  };
  const changed = Object.keys(base).some((k) => base[k] !== f[k]);

  const put = async (body: object) => {
    setBusy(true);
    setError(null);
    try {
      page.setData(await api<BillingPage>("/admin/billing", { method: "PUT", body }));
      hapticNotify("success");
      return true;
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    const fee = toSantim(f.fee!);
    const months = Number(f.freeMonths);
    const grace = Number(f.graceDays);
    const freeReach = f.freeFollowerReach!.trim() === "" ? null : Number(f.freeFollowerReach);
    if (
      fee === null ||
      !Number.isInteger(months) ||
      !Number.isInteger(grace) ||
      (freeReach !== null && !Number.isInteger(freeReach))
    )
      return setError(w.checkNumbers);
    const ok = await put({
      openingFeeSantim: fee,
      freeMonths: months,
      graceDays: grace,
      freeFollowerReach: freeReach,
      payTo: {
        telebirrNumber: f.telebirrNumber!.trim() || null,
        telebirrName: f.telebirrName!.trim() || null,
        bankName: f.bankName!.trim() || null,
        bankAccount: f.bankAccount!.trim() || null,
        bankAccountName: f.bankAccountName!.trim() || null,
      },
    });
    if (ok) {
      setForm(null);
      setSaved(true);
    }
  };

  if (asking !== null)
    return (
      <div className="app" style={{ paddingBottom: 190 }}>
        <PageTitle text={asking ? w.paywallOnQ : w.paywallOffQ} />
        <p className="lead">{asking ? w.paywallOnNote(s.freeMonths) : w.paywallOffNote}</p>
        {error && <Notice text={error} error />}
        <div className="bar col">
          <button
            className={`pill ${asking ? "blue" : "red"}`}
            disabled={busy}
            onClick={() => void put({ enabled: asking }).then((ok) => ok && setAsking(null))}
          >
            {asking ? w.switchOn : w.turnOff}
          </button>
          <button className="pill grey" disabled={busy} onClick={() => setAsking(null)}>
            {w.cancel}
          </button>
        </div>
      </div>
    );

  const input = (
    k: string,
    label: string,
    opts: { hint?: string; unit?: string; numeric?: boolean; max?: number } = {},
  ) => (
    <label className="it" key={k}>
      <label>{label}</label>
      <input
        value={f[k]}
        inputMode={opts.numeric ? "decimal" : undefined}
        placeholder={opts.hint}
        maxLength={opts.max ?? 60}
        onChange={(e) => set(k, e.target.value)}
      />
      {opts.unit && f[k]!.trim() && <em>{opts.unit}</em>}
    </label>
  );

  return (
    <div className="app wide" style={{ paddingBottom: changed ? 120 : 40 }}>
      <PageTitle text={w.paywall} />
      <p className="lead">{w.paywallLead}</p>
      {error && <Notice text={error} error />}
      {saved && <Notice text={w.savedWord} />}
      <div className="g">
        <div className="it tall">
          <div className="tile" style={{ background: s.enabled ? "#34c759" : "#c7c7cc" }}>
            <Icon name="cash" size={18} />
          </div>
          <span>
            {w.shopsPay}
            <small className="sub">
              {s.enabled && s.enabledAt ? w.onSince(when(s.enabledAt)) : w.paywallOffNoteShort}
            </small>
          </span>
          <Toggle
            on={s.enabled}
            label={w.shopsPay}
            disabled={busy || changed}
            onChange={(on) => {
              setError(null);
              setAsking(on);
            }}
          />
        </div>
        <button className="it" onClick={() => nav.go({ name: "adminPayments" })}>
          <div className="tile" style={{ background: "#ff9500" }}>
            <Icon name="list" size={18} />
          </div>
          <span>{w.paymentsWord}</span>
          <Chev />
        </button>
      </div>
      {changed && s.enabled === false && <p className="gl">{w.saveBeforeSwitch}</p>}

      <div className="gl">{w.charges}</div>
      <div className="g nt">
        {input("fee", w.openingFee, { hint: "0", unit: "ETB", numeric: true, max: 12 })}
        {input("freeMonths", w.freeMonthsLabel, { hint: "1", numeric: true, max: 2 })}
        {input("graceDays", w.graceDaysLabel, { hint: "3", numeric: true, max: 2 })}
        {input("freeFollowerReach", w.freeFollowerReachLabel, { hint: w.noLimit, numeric: true, max: 8 })}
      </div>
      <p className="gl" style={{ marginTop: -10, marginBottom: 14 }}>
        {w.chargesNote}
      </p>

      <div className="g nt">
        <div className="it tall">
          <span>
            {tc().freeForAll}
            <small className="sub">{tc().freeForAllNote}</small>
          </span>
          <Toggle
            on={s.channelsFree}
            label={tc().freeForAll}
            disabled={busy}
            onChange={(channelsFree) => void put({ channelsFree })}
          />
        </div>
        <div className="it tall">
          <span>
            {tw().freeForAll}
            <small className="sub">{tw().freeForAllNote}</small>
          </span>
          <Toggle
            on={s.searchWordsFree}
            label={tw().freeForAll}
            disabled={busy}
            onChange={(searchWordsFree) => void put({ searchWordsFree })}
          />
        </div>
      </div>

      <div className="gl">{ta().toolsFree}</div>
      <div className="g nt">
        {PAID_TOOLS.map((tool) => (
          <div className="it" key={tool}>
            <span>{ta().tool[tool]}</span>
            <Toggle
              on={s.freeTools.includes(tool)}
              label={ta().tool[tool]!}
              disabled={busy}
              onChange={(on) =>
                void put({ freeTools: PAID_TOOLS.filter((x) => (x === tool ? on : s.freeTools.includes(x))) })
              }
            />
          </div>
        ))}
      </div>
      <p className="gl" style={{ marginTop: -10, marginBottom: 14 }}>
        {ta().toolsFreeNote}
      </p>

      <div className="gl">{w.whereShopsPay}</div>
      <div className="g nt">
        {input("telebirrNumber", w.telebirrNumber, { hint: "09…", max: 20 })}
        {input("telebirrName", w.accountName, { max: 60 })}
      </div>
      <div className="g nt">
        {input("bankName", w.bankName, { max: 60 })}
        {input("bankAccount", w.accountNumber, { max: 30 })}
        {input("bankAccountName", w.accountName, { max: 60 })}
      </div>
      <p className="gl" style={{ marginTop: -10, marginBottom: 14 }}>
        {w.accountsNote}
      </p>

      <div className="gl">{w.plansWord}</div>
      <div className="g">
        {d.plans.map((p) => (
          <button key={p.id} className="it tall" onClick={() => nav.go({ name: "adminPlan", id: p.id })}>
            <span className={p.active ? "" : "muted"}>
              {p.name}
              <small className="sub">
                {[p.monthlySantim ? w.perMonth(etb(p.monthlySantim)) : w.noPriceYet, planLimitsText(p)].join(
                  " · ",
                )}
              </small>
            </span>
            {!p.active && <em>{w.hiddenWord}</em>}
            <Chev />
          </button>
        ))}
        <button className="it" onClick={() => nav.go({ name: "adminPlan" })}>
          <span style={{ color: "var(--a-ink, var(--a))" }}>{w.addPlan}</span>
        </button>
      </div>

      {changed && (
        <div className="bar col">
          <button className="pill blue" disabled={busy} onClick={() => void save()}>
            {busy ? w.loading : w.save}
          </button>
        </div>
      )}
    </div>
  );
}

export function AdminPlanView({ id, nav }: { id?: number; nav: Nav }) {
  const w = t();
  const page = useLoad(() => api<BillingPage>("/admin/billing"), []);
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [flags, setFlags] = useState<{
    hide: boolean;
    tools: boolean;
    channels: boolean;
    searches: boolean;
    active: boolean;
    sell: string[];
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  if (!page.data) return <Loading />;
  const plan = id ? page.data.plans.find((p) => p.id === id) : undefined;
  if (id && !plan) return <Center ring={{ icon: "alert", tone: "grey" }} title={w.notFound} />;
  const base = {
    name: plan?.name ?? "",
    monthly: birr(plan?.monthlySantim ?? 0),
    yearly: birr(plan?.yearlySantim ?? 0),
    maxProducts: plan?.maxProducts ? String(plan.maxProducts) : "",
    maxTeam: plan?.maxTeam ? String(plan.maxTeam) : "",
    followerReach: plan?.followerReach != null ? String(plan.followerReach) : "",
  };
  const f: Record<string, string> = form ?? base;
  const fl = flags ?? {
    hide: plan?.hideOtherShops ?? false,
    tools: plan?.ownerTools ?? true,
    channels: plan?.channelPosts ?? true,
    searches: plan?.searchWords ?? true,
    active: plan?.active ?? true,
    sell: plan?.tools ?? [...PAID_TOOLS],
  };
  const set = (k: string, v: string) => setForm({ ...f, [k]: v });

  const save = async () => {
    const monthly = toSantim(f.monthly!);
    const yearly = toSantim(f.yearly!);
    const limit = (v: string) => (v.trim() === "" ? null : Number(v));
    const maxProducts = limit(f.maxProducts!);
    const maxTeam = limit(f.maxTeam!);
    const followerReach = limit(f.followerReach!);
    if (
      monthly === null ||
      yearly === null ||
      (maxProducts !== null && !Number.isInteger(maxProducts)) ||
      (maxTeam !== null && !Number.isInteger(maxTeam)) ||
      (followerReach !== null && !Number.isInteger(followerReach))
    )
      return setError(w.checkNumbers);
    setBusy(true);
    setError(null);
    try {
      await api(id ? `/admin/plans/${id}` : "/admin/plans", {
        method: id ? "PUT" : "POST",
        body: {
          name: f.name!,
          monthlySantim: monthly,
          yearlySantim: yearly,
          maxProducts,
          maxTeam,
          followerReach,
          hideOtherShops: fl.hide,
          ownerTools: fl.tools,
          channelPosts: fl.channels,
          tools: fl.sell,
          searchWords: fl.searches,
          active: fl.active,
          sort: plan?.sort ?? page.data!.plans.length + 1,
        },
      });
      hapticNotify("success");
      nav.back();
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
      setBusy(false);
    }
  };

  const row = (k: string, label: string, hint: string, unit?: string, numeric = true, max = 12) => (
    <label className="it">
      <label>{label}</label>
      <input
        value={f[k]}
        inputMode={numeric ? "decimal" : undefined}
        placeholder={hint}
        maxLength={max}
        onChange={(e) => set(k, e.target.value)}
      />
      {unit && f[k]!.trim() && <em>{unit}</em>}
    </label>
  );

  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      <PageTitle text={plan ? plan.name : w.addPlan} />
      {error && <Notice text={error} error />}
      <div className="g nt">{row("name", w.planName, w.planNameHint, undefined, false, 40)}</div>
      <div className="gl">{w.prices}</div>
      <div className="g nt">
        {row("monthly", w.perMonthLabel, "0", "ETB")}
        {row("yearly", w.perYearLabel, w.optional, "ETB")}
      </div>
      <p className="gl" style={{ marginTop: -10, marginBottom: 14 }}>
        {w.yearlyNote}
      </p>
      <div className="gl">{w.whatItAllows}</div>
      <div className="g nt">
        {row("maxProducts", w.productsLimit, w.noLimit)}
        {row("maxTeam", w.teamLimit, w.noLimit)}
        {row("followerReach", w.followersReached, w.noLimit)}
      </div>
      <p className="gl" style={{ marginTop: -10, marginBottom: 14 }}>
        {w.followersReachedNote}
      </p>
      <div className="g nt">
        <div className="it tall">
          <span>
            {w.hideOtherShopsLabel}
            <small className="sub">{w.hideOtherShopsNote}</small>
          </span>
          <Toggle on={fl.hide} label={w.hideOtherShopsLabel} onChange={(hide) => setFlags({ ...fl, hide })} />
        </div>
        <div className="it tall">
          <span>
            {tp().toolsOnPlan}
            <small className="sub">{tp().toolsOnPlanNote}</small>
          </span>
          <Toggle on={fl.tools} label={tp().toolsOnPlan} onChange={(tools) => setFlags({ ...fl, tools })} />
        </div>
        <div className="it tall">
          <span>
            {tc().title}
            <small className="sub">{tc().planNote}</small>
          </span>
          <Toggle
            on={fl.channels}
            label={tc().title}
            onChange={(channels) => setFlags({ ...fl, channels })}
          />
        </div>
        <div className="it tall">
          <span>
            {tw().title}
            <small className="sub">{tw().planNote}</small>
          </span>
          <Toggle
            on={fl.searches}
            label={tw().title}
            onChange={(searches) => setFlags({ ...fl, searches })}
          />
        </div>
        <div className="it tall">
          <span>
            {w.offerPlan}
            <small className="sub">{w.offerPlanNote}</small>
          </span>
          <Toggle on={fl.active} label={w.offerPlan} onChange={(active) => setFlags({ ...fl, active })} />
        </div>
      </div>
      <div className="gl">{ta().toolsTitle}</div>
      <div className="g nt">
        {PAID_TOOLS.map((tool) => (
          <div className="it" key={tool}>
            <span>{ta().tool[tool]}</span>
            <Toggle
              on={fl.sell.includes(tool)}
              label={ta().tool[tool]!}
              onChange={(on) =>
                setFlags({ ...fl, sell: PAID_TOOLS.filter((x) => (x === tool ? on : fl.sell.includes(x))) })
              }
            />
          </div>
        ))}
      </div>
      <div className="bar col">
        <button
          className="pill blue"
          disabled={busy || f.name!.trim().length < 2}
          onClick={() => void save()}
        >
          {busy ? w.loading : w.save}
        </button>
      </div>
    </div>
  );
}

// ── Checking payments: super admins and reviewers ──────────────

export function AdminPaymentsView({ nav, tab: start }: { nav: Nav; tab?: PaymentTab }) {
  const w = t();
  const [tab, setTab] = useState<PaymentTab>(start ?? "waiting");
  const list = useLoad(() => api<PaymentList>(`/admin/payments?tab=${tab}`), [tab]);
  const c = list.data?.counts;
  return (
    <div className="app wide">
      <PageTitle text={w.paymentsWord} />
      <div className="seg">
        {(["waiting", "refund", "done"] as const).map((x) => (
          <button
            key={x}
            className={tab === x ? "s" : ""}
            onClick={() => {
              haptic();
              setTab(x);
            }}
          >
            {w.paymentTab[x]}
            {x !== "done" && c && c[x] > 0 ? ` (${c[x]})` : ""}
          </button>
        ))}
      </div>
      {list.error && !list.data ? (
        <Failed text={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading />
      ) : list.data.payments.length === 0 && !list.data.returns?.length ? (
        <p className="empty">{w.noPayments}</p>
      ) : (
        <div className="g">
          {list.data.returns?.map((r) => (
            <button key={`r${r.id}`} className="or" onClick={() => nav.go({ name: "adminReturn", id: r.id })}>
              <div className="tile" style={{ background: "#ff9500" }}>
                <Icon name="again" size={18} />
              </div>
              <div className="m">
                <b>{r.name}</b>
                <div className="v">{[tdp().askedBack, when(r.at)].join(" · ")}</div>
              </div>
              <div className="rt">
                <b>{amount(r.santim)}</b>
                <span className="cp ac">{tdp().returnStatus.waiting}</span>
              </div>
              <Chev />
            </button>
          ))}
          {list.data.payments.map((p) => (
            <button key={p.id} className="or" onClick={() => nav.go({ name: "adminPayment", id: p.id })}>
              <div
                className="tile"
                style={{
                  background:
                    p.kind === "opening"
                      ? "#5856d6"
                      : p.kind === "ad"
                        ? "#2a78c0"
                        : p.kind === "deal"
                          ? "var(--dealtile)"
                          : p.kind === "thing"
                            ? "#ff9500"
                            : p.kind === "deposit" || p.kind === "hosting"
                              ? "#af52de"
                              : "#34c759",
                }}
              >
                <Icon
                  name={
                    p.kind === "ad"
                      ? "megaphone"
                      : p.kind === "deal"
                        ? "clock"
                        : p.kind === "thing"
                          ? "tag"
                          : p.kind === "deposit" || p.kind === "hosting"
                            ? "gavel"
                            : "cash"
                  }
                  size={18}
                />
              </div>
              <div className="m">
                <b>
                  {(p.kind === "deposit" ? p.personName : p.thingName) ??
                    p.shopName ??
                    w.requestNumber(p.applicationId ?? 0)}
                </b>
                <div className="v">
                  {[
                    p.kind === "opening"
                      ? w.openingFee
                      : p.kind === "ad"
                        ? w.adPayment
                        : p.kind === "deal"
                          ? [tds().topPayment, p.itemName].filter(Boolean).join(", ")
                          : p.kind === "thing"
                            ? ts().oneMorePayment
                            : p.kind === "deposit"
                              ? tdp().deposit
                              : p.kind === "hosting"
                                ? [tdp().hostFee, p.itemName].filter(Boolean).join(", ")
                                : [p.planName, p.months ? w.nMonths(p.months) : null]
                                    .filter(Boolean)
                                    .join(", "),
                    w.payMethod[p.method],
                    when(p.createdAt),
                  ].join(" · ")}
                </div>
              </div>
              <div className="rt">
                <b>{amount(p.amountSantim)}</b>
                <span className={`cp ${STATUS_CHIP[p.status]}`}>{w.paymentStatus[p.status]}</span>
              </div>
              <Chev />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminPaymentView({ id, me, nav }: { id: number; me: Me; nav: Nav }) {
  const w = t();
  const page = useLoad(() => api<PaymentDetail>(`/admin/payments/${id}`), [id]);
  const [rejecting, setRejecting] = useState(false);
  const [missing, setMissing] = useState(false);
  const [note, setNote] = useState("");
  const [refund, setRefund] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const p = page.data;
  if (!p) return <Loading />;

  const act = async (path: string, body: object = {}) => {
    setBusy(true);
    setError(null);
    try {
      page.setData(await api<PaymentDetail>(`/admin/payments/${id}/${path}`, { body }));
      hapticNotify("success");
      setRejecting(false);
      setMissing(false);
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (missing)
    return (
      <div className="app" style={{ paddingBottom: 190 }}>
        <PageTitle text={w.notReceivedQ} />
        <p className="lead">{w.notReceivedNote}</p>
        <div className="g">
          <label className="it">
            <textarea
              value={note}
              maxLength={300}
              rows={3}
              placeholder={w.notReceivedHint}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        </div>
        <NeedLetters text={note} min={5} />
        {error && <Notice text={error} error />}
        <div className="bar col">
          <button
            className="pill red"
            disabled={busy || letters(note) < 5}
            onClick={() => void act("not-received", { note: note.trim() })}
          >
            {busy ? w.loading : w.notReceived}
          </button>
          <button className="pill grey" disabled={busy} onClick={() => setMissing(false)}>
            {w.cancel}
          </button>
        </div>
      </div>
    );

  if (rejecting)
    return (
      <div className="app" style={{ paddingBottom: 190 }}>
        <PageTitle text={w.rejectPaymentQ} />
        <p className="lead">{refund ? w.rejectRefundNote : w.rejectPaymentNote}</p>
        <div className="g">
          <label className="it">
            <textarea
              value={note}
              maxLength={300}
              rows={3}
              placeholder={refund ? w.rejectRefundHint : w.rejectReasonHint}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        </div>
        <NeedLetters text={note} min={5} />
        <div className="g">
          <div className="it tall">
            <span>
              {w.moneyReceived}
              <small className="sub">{w.moneyReceivedNote}</small>
            </span>
            <Toggle on={refund} label={w.moneyReceived} disabled={busy} onChange={setRefund} />
          </div>
        </div>
        {error && <Notice text={error} error />}
        <div className="bar col">
          <button
            className="pill red"
            disabled={busy || letters(note) < 5}
            onClick={() => void act("reject", { note: note.trim(), refund })}
          >
            {w.rejectPayment}
          </button>
          <button className="pill grey" disabled={busy} onClick={() => setRejecting(false)}>
            {w.cancel}
          </button>
        </div>
      </div>
    );

  const isPlan = p.kind === "plan";
  // A fee for one more thing (views/ThingViews.tsx) is confirmed here too, like a plan.
  const isThing = p.kind === "thing";
  const canCheck = p.status === "waiting" && ["plan", "thing", "deal", "deposit", "hosting"].includes(p.kind);
  const canRefund = p.status === "to_refund" && me.platformRole === "super_admin";
  return (
    <div className="app" style={{ paddingBottom: canCheck || canRefund ? 190 : 40 }}>
      <PageTitle text={etb(p.amountSantim)} />
      {error && <Notice text={error} error />}
      <div className="g nt lvs">
        {p.kind === "deposit" ? (
          <button className="it kv" onClick={() => nav.go({ name: "adminBuyer", id: p.submittedBy })}>
            <span>{tdp().person}</span>
            <em>{p.personName ?? "–"}</em>
            <Chev />
          </button>
        ) : isThing ? null : p.shopName ? (
          <button className="it kv" onClick={() => p.shopId && nav.go({ name: "adminShop", id: p.shopId })}>
            <span>{w.shopWord}</span>
            <em>{p.shopName}</em>
            <Chev />
          </button>
        ) : (
          <button
            className="it kv"
            onClick={() => p.applicationId && nav.go({ name: "adminRequest", id: p.applicationId })}
          >
            <span>{w.requestWord}</span>
            <em>{w.requestNumber(p.applicationId ?? 0)}</em>
            <Chev />
          </button>
        )}
        {isThing ? (
          <button
            className="it kv"
            disabled={!p.thingId}
            onClick={() => p.thingId && nav.go({ name: "adminThing", id: p.thingId })}
          >
            <span>{ts().oneMorePayment}</span>
            <em>{p.thingName ?? "–"}</em>
            <Chev />
          </button>
        ) : p.kind === "ad" && p.adId ? (
          <button className="it kv" onClick={() => nav.go({ name: "adminAd", id: p.adId! })}>
            <span>{w.forWord}</span>
            <em>{w.openAd}</em>
            <Chev />
          </button>
        ) : (
          <div className="it kv">
            <span>{w.forWord}</span>
            <em>
              {isPlan
                ? [p.planName, p.months ? w.nMonths(p.months) : null].filter(Boolean).join(", ")
                : p.kind === "deal"
                  ? [tds().topPayment, p.itemName].filter(Boolean).join(", ")
                  : p.kind === "hosting"
                    ? [tdp().hostFee, p.itemName].filter(Boolean).join(", ")
                    : p.kind === "deposit"
                      ? tdp().deposit
                      : w.openingFee}
            </em>
          </div>
        )}
        {p.feeNowSantim != null && p.feeNowSantim !== p.amountSantim && (
          <div className="it kv">
            <span>{tdp().feeNow}</span>
            <em>{etb(p.feeNowSantim)}</em>
          </div>
        )}
        <div className="it kv">
          <span>{w.paidBy}</span>
          <em>{w.payMethod[p.method]}</em>
        </div>
        <div className="it kv">
          <span>{w.transactionNumber}</span>
          <em style={{ userSelect: "all" }}>{p.reference}</em>
        </div>
        <div className="it kv">
          <span>{w.sentWord}</span>
          <em>{when(p.createdAt)}</em>
        </div>
        <div className="it kv">
          <span>{w.statusWord}</span>
          <em>
            <span className={`cp ${STATUS_CHIP[p.status]}`}>{w.paymentStatus[p.status]}</span>
          </em>
        </div>
        {p.coveredUntil && (
          <div className="it kv">
            <span>{w.coversUntil}</span>
            <em>{dayOnly(p.coveredUntil)}</em>
          </div>
        )}
        {p.note && (
          <div className="it tall">
            <span>
              {w.reasonLabel}
              <small className="sub">{p.note}</small>
            </span>
          </div>
        )}
      </div>
      <div className="g">
        <button
          className="it"
          disabled={!p.hasReceipt}
          onClick={() => nav.go({ name: "adminReceipt", id, title: w.receiptPhoto })}
        >
          <div className="tile" style={{ background: "#34c759" }}>
            <Icon name="doc" size={17} />
          </div>
          <span>{w.receiptPhoto}</span>
          <em className="lnk" style={{ padding: 0 }}>
            {p.hasReceipt ? w.view : "—"}
          </em>
        </button>
      </div>
      <p className="gl" style={{ marginTop: -10 }}>
        {p.kind !== "opening" ? w.checkStatementNote : w.openingFeeNote}
      </p>
      {canCheck && (
        <div className="bar col">
          <button className="pill blue" disabled={busy} onClick={() => void act("confirm")}>
            {busy ? w.loading : w.confirmPayment}
          </button>
          <button
            className="pill grey"
            disabled={busy}
            onClick={() => {
              setNote("");
              setRefund(false);
              setError(null);
              setRejecting(true);
            }}
          >
            {w.rejectPayment}
          </button>
        </div>
      )}
      {canRefund && (
        <div className="bar col">
          <button className="pill blue" disabled={busy} onClick={() => void act("refunded")}>
            {busy ? w.loading : w.markRefunded}
          </button>
          <button
            className="pill grey"
            disabled={busy}
            onClick={() => {
              setNote("");
              setError(null);
              setMissing(true);
            }}
          >
            {w.notReceived}
          </button>
        </div>
      )}
    </div>
  );
}

// ── One shop's paid time, on the admin shop page ──────────────

export function AdminShopBillingCard({
  shopId,
  billing,
  canChange,
  onChanged,
}: {
  shopId: number;
  billing: AdminShopBilling;
  canChange: boolean;
  onChanged: () => void;
}) {
  const w = t();
  const [date, setDate] = useState(billing.freeUntil ? billing.freeUntil.slice(0, 10) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const plans = useLoad(
    () =>
      canChange ? api<BillingPage>("/admin/billing").then((d) => d.plans) : Promise.resolve([] as Plan[]),
    [canChange],
  );
  if (!billing.enabled && !billing.freeForever && !billing.freeUntil) return null;
  const cov = coverageText(billing.coverage, billing.freeForever);

  const put = async (body: object) => {
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/shops/${shopId}/billing`, { method: "PUT", body });
      hapticNotify("success");
      onChanged();
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const savedDay = billing.freeUntil ? billing.freeUntil.slice(0, 10) : "";

  return (
    <>
      <div className="gl">{w.planAndPayments}</div>
      {error && <Notice text={error} error />}
      <div className="g nt lvs">
        <div className="it kv">
          <span>{w.statusWord}</span>
          <em className={cov.bad ? "red" : ""}>{cov.text}</em>
        </div>
        {canChange ? (
          <label className="it kv">
            <span>{w.planWord}</span>
            <select
              value={billing.plan?.id ?? ""}
              disabled={busy || !plans.data}
              onChange={(e) => void put({ planId: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">{w.noPlanYet}</option>
              {(plans.data ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <div className="it kv">
            <span>{w.planWord}</span>
            <em>{billing.plan?.name ?? w.noPlanYet}</em>
          </div>
        )}
        {billing.paidUntil && (
          <div className="it kv">
            <span>{w.paidUntilLabel}</span>
            <em>{dayOnly(billing.paidUntil)}</em>
          </div>
        )}
      </div>
      {canChange && (
        <div className="g">
          <div className="it tall">
            <span>
              {w.freeForLife}
              <small className="sub">{w.freeForLifeNote}</small>
            </span>
            <Toggle
              on={billing.freeForever}
              label={w.freeForLife}
              disabled={busy}
              onChange={(on) => void put({ freeForever: on })}
            />
          </div>
          <label className="it">
            <label>{w.freeUntilLabel}</label>
            <input type="date" value={date} disabled={busy} onChange={(e) => setDate(e.target.value)} />
          </label>
          {date !== savedDay && (
            <button
              className="it"
              disabled={busy}
              onClick={() =>
                void put({ freeUntil: date ? new Date(`${date}T23:59:59+03:00`).toISOString() : null })
              }
            >
              <span style={{ color: "var(--a-ink, var(--a))" }}>
                {date ? w.giveFreeUntil(dayOnly(`${date}T12:00:00Z`)) : w.removeFreeTime}
              </span>
            </button>
          )}
        </div>
      )}
    </>
  );
}

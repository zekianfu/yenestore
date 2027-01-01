import { useEffect, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { api, type CodeCheck, type Contact, type Me, type Setup, type ShareKit } from "../lib/api";
import { t } from "../lib/i18n";
import { useLoad, useOffFeatures } from "../lib/load";
import { haptic, hapticNotify, openTelegram } from "../lib/telegram";
import type { Nav } from "../App";
import { Chev, Failed, Loading, Notice, PageTitle, Toast } from "./common";
import { linkPrefix } from "../lib/link-prefix";
import { Field } from "./FormParts";

const roleIn = (me: Me, code: string) => me.shops.find((s) => s.code === code)?.role;
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    hapticNotify("success");
    return true;
  } catch {
    return false;
  }
}

/** A checklist row: a green tick when done, its number when not. */
function Step({
  n,
  done,
  label,
  sub,
  onClick,
}: {
  n: number;
  done: boolean;
  label: string;
  /** A second, smaller line (the shop link under "Shop link", setup.png). */
  sub?: string;
  onClick?: () => void;
}) {
  const inner = (
    <>
      {done ? (
        <div className="box on tick30">
          <Icon name="check" size={16} stroke={3} />
        </div>
      ) : (
        <div className="num">{n}</div>
      )}
      <span>
        {label}
        {sub && <small className="sub">{sub}</small>}
      </span>
      {onClick && <Chev />}
    </>
  );
  const cls = sub ? "it tall" : "it";
  return onClick ? (
    <button className={cls} onClick={onClick}>
      {inner}
    </button>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

/** Set up your shop (picture 5, screen 4): one short list, then Open shop to buyers. */
export function SetupView({
  code,
  me,
  nav,
  onOpened,
}: {
  code: string;
  me: Me;
  nav: Nav;
  onOpened: () => void;
}) {
  const w = t();
  // With adding products paused, the step opens the list, which says so, not an empty form.
  const addingOff = useOffFeatures().has("products");
  const setup = useLoad(() => api<Setup>(`/manage/${code}/setup`), [code]);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const role = roleIn(me, code);
  const shopName = me.shops.find((s) => s.code === code)?.name ?? "";

  if (setup.error && !setup.data) return <Failed text={setup.error} retry={setup.reload} />;
  if (!setup.data) return <Loading />;
  const s = setup.data;
  const editor = role === "owner" || role === "manager";

  if (opened || s.status !== "setup") return <OpenedView code={code} nav={nav} />;

  const open = async () => {
    setBusy(true);
    setError(null);
    haptic("medium");
    try {
      await api<Setup>(`/manage/${code}/open`, { method: "POST" });
      hapticNotify("success");
      setOpened(true);
      onOpened();
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
      setConfirm(false);
      setup.reload();
    } finally {
      setBusy(false);
    }
  };

  const missing = !s.required.product
    ? w.openNeedsProduct
    : !s.required.delivery
      ? w.openNeedsDelivery
      : !s.required.contact
        ? w.openNeedsContact
        : role !== "owner"
          ? w.openOwnerOnly
          : w.openReadyNote;

  return (
    <div className="app" style={{ paddingBottom: 170 }}>
      <PageTitle text={w.setUpYourShop} />
      {/* Progress in its own card, then the steps under a title (setup.png, 27 Dec). */}
      <div className="g setup-prog">
        <div className="steps">
          <small>{w.doneOf(s.done, s.total)}</small>
        </div>
        <div className="prog-bars" aria-hidden>
          {Array.from({ length: s.total }, (_, i) => (
            <i key={i} className={i < s.done ? "on" : ""} />
          ))}
        </div>
      </div>
      {error && <Notice text={error} error />}
      <div className="gl">{w.setupStepsTitle}</div>
      <div className="g">
        <Step
          n={1}
          done={s.required.link}
          label={w.setupLink}
          sub={s.required.link ? s.link.replace(/^https:\/\//, "") : undefined}
          onClick={() => nav.go({ name: "manageSetupLink", code, setup: true })}
        />
        <Step
          n={2}
          done={s.required.look}
          label={w.setupLook}
          onClick={() => nav.go({ name: "manageLook", code, setup: true })}
        />
        <Step
          n={3}
          done={s.required.product}
          label={w.setupProduct}
          onClick={() =>
            nav.go(
              s.required.product || !editor || addingOff
                ? { name: "manageProducts", code }
                : { name: "manageProduct", code, setup: true },
            )
          }
        />
        <Step
          n={4}
          done={s.required.delivery}
          label={w.setupDelivery}
          onClick={() => nav.go({ name: "manageDelivery", code, setup: true })}
        />
        <Step
          n={5}
          done={s.required.contact}
          label={w.setupContact}
          onClick={editor ? () => nav.go({ name: "manageContact", code, setup: true }) : undefined}
        />
      </div>

      <div className="gl">{w.setupMore}</div>
      <div className="g">
        <button className="it" disabled={!editor} onClick={() => nav.go({ name: "managePolicies", code })}>
          <span>{w.setupPolicies}</span>
          {s.optional.policies ? (
            <em className="good">
              <Icon name="check" size={18} stroke={2.6} />
            </em>
          ) : (
            <em>{w.optional}</em>
          )}
          {editor && <Chev />}
        </button>
        {role === "owner" && (
          <button className="it" onClick={() => nav.go({ name: "manageTeam", code })}>
            <span>{w.setupTeam}</span>
            {s.optional.team ? (
              <em className="good">
                <Icon name="check" size={18} stroke={2.6} />
              </em>
            ) : (
              <em>{w.optional}</em>
            )}
            <Chev />
          </button>
        )}
        <div className="it">
          <span>{w.setupOwnBot}</span>
          <em>{w.later}</em>
        </div>
      </div>

      <div className="gl">{w.setupLink}</div>
      <div className="g">
        <div className="it kv">
          <span>{w.linkWord}</span>
          <em className="linkline">{s.link.replace(/^https:\/\//, "")}</em>
        </div>
        <button
          className="it"
          onClick={() => void copyText(s.link).then((ok) => setToast(ok ? w.copied : w.copyFailedShort))}
        >
          <span style={{ color: "var(--a-ink, var(--a))" }}>{w.copyLink}</span>
        </button>
      </div>

      <div className="bar col">
        {confirm ? (
          <>
            <p style={{ fontSize: 14.5, color: "var(--ink)" }}>
              <b>{w.openConfirm(shopName)}</b>
              <br />
              {w.openConfirmNote}
            </p>
            <div className="pair">
              <button className="pill grey" disabled={busy} onClick={() => setConfirm(false)}>
                {w.cancel}
              </button>
              <button className="pill blue" disabled={busy} onClick={() => void open()}>
                {busy ? w.loading : w.openNow}
              </button>
            </div>
          </>
        ) : (
          <>
            <button
              className="pill blue"
              disabled={!s.canOpen || role !== "owner"}
              onClick={() => {
                haptic();
                setConfirm(true);
              }}
            >
              {w.openShop}
            </button>
            <p>{missing}</p>
          </>
        )}
      </div>
      {toast && <Toast text={toast} onDone={() => setToast(null)} />}
    </div>
  );
}

/** Shown once the shop is open: the share kit is in the chat, and here. */
function OpenedView({ code, nav }: { code: string; nav: Nav }) {
  const w = t();
  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      <div className="done">
        <div className="ring">
          <Icon name="check" size={32} stroke={2.6} />
        </div>
        <h1>{w.openedTitle}</h1>
        <p>{w.openedNote}</p>
      </div>
      <div className="bar col">
        <button className="pill blue" onClick={() => nav.go({ name: "manageShare", code })}>
          {w.seeShareKit}
        </button>
        <button className="pill grey" onClick={() => nav.replace({ name: "manageHome", code })}>
          {w.goToOrders}
        </button>
      </div>
    </div>
  );
}

/** Picking the shop link, with a live "available" check. */
export function SetupLinkView({
  code,
  me,
  onChanged,
  onContinue,
}: {
  code: string;
  me: Me;
  onChanged: (newCode: string) => void;
  /** Opened from the setup checklist: keeping the link goes on to the next step. */
  onContinue?: () => Promise<void>;
}) {
  const w = t();
  const setup = useLoad(() => api<Setup>(`/manage/${code}/setup`), [code]);
  const [value, setValue] = useState(code);
  const [check, setCheck] = useState<CodeCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const asked = useRef(0);
  const owner = roleIn(me, code) === "owner";
  // Look (the next step) only has a way on for owners and managers.
  const canEdit = owner || roleIn(me, code) === "manager";
  const open = setup.data ? setup.data.status !== "setup" : false;

  useEffect(() => {
    // An older answer is ignored below: it only counts when it is for the code now typed.
    if (value === code || !owner || open) return;
    const n = ++asked.current;
    const id = setTimeout(() => {
      api<CodeCheck>(`/manage/${code}/setup/code-check?c=${encodeURIComponent(value)}`)
        .then((c) => n === asked.current && setCheck(c))
        .catch(() => n === asked.current && setCheck(null));
    }, 350);
    return () => clearTimeout(id);
  }, [value, code, owner, open]);

  if (setup.error && !setup.data) return <Failed text={setup.error} retry={setup.reload} />;
  if (!setup.data) return <Loading />;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await api<Setup>(`/manage/${code}/setup/code`, { method: "PUT", body: { code: value } });
      hapticNotify("success");
      onChanged(next.code);
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const fresh = check && check.code === value;
  const status =
    value === code ? null : !fresh ? w.linkChecking : check.available ? w.linkAvailable : check.problem;

  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      <PageTitle text={w.setupLink} />
      {error && <Notice text={error} error />}
      <div className="fqs">
        <Field label={w.linkName} htmlFor="setup-link">
          <input
            id="setup-link"
            className="fq-in"
            value={value}
            disabled={!owner || open || busy}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={30}
            onChange={(e) => setValue(e.target.value.toLowerCase().replace(/\s+/g, "-"))}
          />
          <p className="fq-h linkline" style={{ padding: 0 }}>
            {linkPrefix(setup.data.link, setup.data.code)}
            <b>{value || "…"}</b>
          </p>
          <p
            className="fq-h"
            style={{
              color: !fresh || value === code ? undefined : check.available ? "var(--green)" : "var(--red)",
            }}
          >
            {open ? w.linkLocked : !owner ? w.linkOwnerOnly : (status ?? w.linkRules)}
          </p>
        </Field>
      </div>
      {owner && !open && (
        <div className="bar col">
          {onContinue && value === code ? (
            <button className="pill blue" disabled={busy} onClick={() => void onContinue()}>
              {w.continue}
            </button>
          ) : (
            <button
              className="pill blue"
              disabled={busy || value === code || !fresh || !check.available}
              onClick={() => void save()}
            >
              {busy ? w.loading : onContinue ? w.saveContinue : w.save}
            </button>
          )}
        </div>
      )}
      {!(owner && !open) && onContinue && canEdit && (
        <div className="bar col">
          <button className="pill blue" onClick={() => void onContinue()}>
            {w.continue}
          </button>
        </div>
      )}
    </div>
  );
}

/** Phone shown to buyers, and opening hours. */
export function ContactView({
  code,
  onSaved,
  onContinue,
}: {
  code: string;
  onSaved: () => void;
  /** Opened from the setup checklist: saving goes on to the next step. */
  onContinue?: () => Promise<void>;
}) {
  const contact = useLoad(() => api<Contact>(`/manage/${code}/contact`), [code]);
  if (contact.error && !contact.data) return <Failed text={contact.error} retry={contact.reload} />;
  if (!contact.data) return <Loading />;
  return <ContactForm code={code} start={contact.data} onSaved={onSaved} onContinue={onContinue} />;
}

function ContactForm({
  code,
  start,
  onSaved,
  onContinue,
}: {
  code: string;
  start: Contact;
  onSaved: () => void;
  onContinue?: () => Promise<void>;
}) {
  const w = t();
  const local = (p: string | null | undefined) => (p ? `0${p.slice(4)}` : "");
  // Until a shop phone is saved, the owner's own number is offered, to confirm or change.
  const [offered, setOffered] = useState(!start.phone && Boolean(start.suggestedPhone));
  const [phone, setPhone] = useState(local(start.phone ?? start.suggestedPhone));
  const [hours, setHours] = useState(start.hoursText ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const saved = await api<Contact>(`/manage/${code}/contact`, {
        method: "PUT",
        body: { phone, hoursText: hours.trim() || null },
      });
      setPhone(saved.phone ? `0${saved.phone.slice(4)}` : "");
      setHours(saved.hoursText ?? "");
      setOffered(false);
      hapticNotify("success");
      onSaved();
      // In setup, stay busy until the next step opens.
      if (onContinue) await onContinue();
      else setToast(w.saved);
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      <PageTitle text={w.contactTitle} />
      {error && <Notice text={error} error />}
      <div className="fqs">
        <Field
          label={w.shopPhone}
          htmlFor="setup-phone"
          hint={offered ? `${w.contactOffered} ${w.contactNote}` : w.contactNote}
        >
          <input
            id="setup-phone"
            className="fq-in"
            type="tel"
            inputMode="tel"
            value={phone}
            placeholder={w.phoneHint}
            maxLength={20}
            onChange={(e) => setPhone(e.target.value)}
          />
        </Field>
        <Field label={w.hoursLabel} optional htmlFor="setup-hours">
          <input
            id="setup-hours"
            className="fq-in"
            value={hours}
            placeholder={w.hoursHint}
            maxLength={120}
            onChange={(e) => setHours(e.target.value)}
          />
        </Field>
      </div>
      <div className="bar col">
        {onContinue && start.phone && phone === local(start.phone) && hours === (start.hoursText ?? "") ? (
          <button className="pill blue" onClick={() => void onContinue()}>
            {w.continue}
          </button>
        ) : (
          <button className="pill blue" disabled={busy || !phone.trim()} onClick={() => void save()}>
            {busy ? w.loading : onContinue ? w.saveContinue : w.save}
          </button>
        )}
      </div>
      {toast && <Toast text={toast} onDone={() => setToast(null)} />}
    </div>
  );
}

/** Returns and warranty text shown to buyers, with a ready text to start from. */
export function PoliciesView({ code }: { code: string }) {
  const policies = useLoad(() => api<{ policyText: string | null }>(`/manage/${code}/policies`), [code]);
  if (policies.error && !policies.data) return <Failed text={policies.error} retry={policies.reload} />;
  if (!policies.data) return <Loading />;
  return <PoliciesForm code={code} start={policies.data.policyText ?? ""} />;
}

function PoliciesForm({ code, start }: { code: string; start: string }) {
  const w = t();
  const [text, setText] = useState(start);
  const [savedText, setSavedText] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const saved = await api<{ policyText: string | null }>(`/manage/${code}/policies`, {
        method: "PUT",
        body: { policyText: text.trim() || null },
      });
      setText(saved.policyText ?? "");
      setSavedText(saved.policyText ?? "");
      hapticNotify("success");
      setToast(w.saved);
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app" style={{ paddingBottom: 120 }}>
      <PageTitle text={w.setupPolicies} />
      {error && <Notice text={error} error />}
      <div className="g">
        <div className="it">
          <textarea
            rows={7}
            value={text}
            placeholder={w.policiesHint}
            maxLength={1500}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        {!text.trim() && (
          <button className="it" onClick={() => setText(w.readyPolicy)}>
            <span style={{ color: "var(--a-ink, var(--a))" }}>{w.useReadyText}</span>
          </button>
        )}
      </div>
      <p className="gl" style={{ marginTop: -10 }}>
        {w.policiesNote}
      </p>
      <div className="bar col">
        <button
          className="pill blue"
          disabled={busy || text.trim() === savedText.trim()}
          onClick={() => void save()}
        >
          {busy ? w.loading : w.save}
        </button>
      </div>
      {toast && <Toast text={toast} onDone={() => setToast(null)} />}
    </div>
  );
}

/** The share kit: QR code to print, the link, and a post to forward. */
export function ShareKitView({ code, me }: { code: string; me: Me }) {
  const w = t();
  const kit = useLoad(() => api<ShareKit>(`/manage/${code}/share`), [code]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const shopName = me.shops.find((s) => s.code === code)?.name ?? "";

  if (kit.error && !kit.data) return <Failed text={kit.error} retry={kit.reload} />;
  if (!kit.data) return <Loading />;
  const k = kit.data;

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/manage/${code}/share/send`, { method: "POST" });
      hapticNotify("success");
      setToast(w.kitSent);
    } catch (err) {
      hapticNotify("error");
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app" style={{ paddingBottom: 190 }}>
      <PageTitle text={w.shareKit} />
      <p className="lead">{w.shareKitNote}</p>
      {error && <Notice text={error} error />}
      <div className="g">
        <div className="qr">
          <img src={k.qr} alt={shopName} />
          <b>{shopName}</b>
        </div>
      </div>
      <p className="gl" style={{ marginTop: -10 }}>
        {w.qrSaveNote}
      </p>
      <div className="g">
        <div className="it">
          <span className="linkline">{k.link.replace(/^https:\/\//, "")}</span>
        </div>
        <button
          className="it"
          onClick={() => void copyText(k.link).then((ok) => setToast(ok ? w.copied : w.copyFailedShort))}
        >
          <span style={{ color: "var(--a-ink, var(--a))" }}>{w.copyLink}</span>
        </button>
      </div>
      <div className="gl">{w.postToForward}</div>
      <div className="g">
        <div className="it">
          <span className="post">{k.post}</span>
        </div>
      </div>
      <div className="bar col">
        <button
          className="pill blue"
          onClick={() =>
            openTelegram(
              `https://t.me/share/url?url=${encodeURIComponent(k.link)}&text=${encodeURIComponent(
                k.post.replace(k.link, "").trim(),
              )}`,
            )
          }
        >
          {w.shareShop}
        </button>
        <button className="pill grey" disabled={busy} onClick={() => void send()}>
          {busy ? w.loading : w.sendKitToChat}
        </button>
      </div>
      {toast && <Toast text={toast} onDone={() => setToast(null)} />}
    </div>
  );
}

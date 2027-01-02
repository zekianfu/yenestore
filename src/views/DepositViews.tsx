import { useState } from "react";
import type { Nav } from "../App";
import { api, type Me, type OwnerVerify, type PayMethod, type PayTo } from "../lib/api";
import {
  coveredBy,
  depositFor,
  depositToPay,
  type DepositReturn,
  type MyDeposit,
  type ShopAuctions,
} from "../lib/auctions";
import { t } from "../lib/i18n";
import { ta } from "../lib/i18n-auctions";
import { tdp } from "../lib/i18n-deposit";
import { allowLeave, useLeaveGuard } from "../lib/leave-guard";
import { letters, referenceOk } from "../lib/letters";
import { useLoad, when } from "../lib/load";
import { amount, etb } from "../lib/money";
import { uploadTo } from "../lib/photo";
import { useReceipt } from "../lib/receipt";
import { haptic, hapticNotify } from "../lib/telegram";
import { toSantim } from "../lib/variants";
import { useWherePhone } from "../lib/where-phone";
import { PayForm } from "./BillingViews";
import { Chev, Failed, ItemThumb, Loading, NeedLetters, Notice, PageTitle } from "./common";
import { Field } from "./FormParts";
import { Ask, Row } from "./MoneyParts";
import { RuleRow } from "./VerifyViews";
import { PhoneRow } from "./WherePart";

/**
 * The deposit to bid and the fee to host an auction (picture 9, 2 Jan 2027). Both are paid by hand
 * like a plan: the transaction number and the receipt's photo, checked by a person from the team.
 */

const says = (err: unknown) => (err instanceof Error ? err.message : t().errSomething);

/** Picture 9a: how much they want to be able to bid, and what that costs. */
export function DepositSheet({
  me,
  setMe,
  pct,
  hasSantim,
  waitingSantim,
  startSantim,
  onPay,
  onClose,
}: {
  me: Me;
  setMe: (m: Me) => void;
  pct: number;
  hasSantim: number;
  waitingSantim: number;
  /** The bid they were about to make; empty on "Add more". */
  startSantim: number | null;
  onPay: (pay: { santim: number; upToSantim: number }) => void;
  onClose: () => void;
}) {
  const d = tdp();
  const where = useWherePhone(me, setMe);
  const [text, setText] = useState(startSantim ? String(startSantim / 100) : "");
  const most = toSantim(text);
  const whole = most !== null && most > 0 && most % 100 === 0;
  // What is being checked counts: nobody should send the same deposit twice.
  const pay = whole ? depositToPay(most, pct, hasSantim + waitingSantim) : 0;
  const waits = whole && depositToPay(most, pct, hasSantim) > 0;
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet au-sheet" role="dialog" aria-label={d.title} onClick={(e) => e.stopPropagation()}>
        <div className="au-big">
          <b>{d.title}</b>
          <span>{d.lead(pct)}</span>
        </div>
        {waitingSantim > 0 && <Notice text={d.checking(etb(waitingSantim))} />}
        <div className="g">
          <label className="it">
            <span>{d.mostBid}</span>
            <input
              className="au-in"
              inputMode="numeric"
              value={text}
              placeholder="0"
              maxLength={12}
              onChange={(e) => setText(e.target.value.replace(/[^\d,]/g, ""))}
            />
          </label>
          <div className="it kv">
            <span>{d.line(pct)}</span>
            <em>{etb(whole ? depositFor(most, pct) : 0)}</em>
          </div>
          {hasSantim + waitingSantim > 0 && (
            <>
              {hasSantim > 0 && (
                <div className="it kv">
                  <span>{d.have}</span>
                  <em>{etb(hasSantim)}</em>
                </div>
              )}
              {waitingSantim > 0 && (
                <div className="it kv">
                  <span>{d.waiting}</span>
                  <em>{etb(waitingSantim)}</em>
                </div>
              )}
              <div className="it kv sum">
                <span>{d.toPay}</span>
                <em>{etb(pay)}</em>
              </div>
            </>
          )}
          {!me.phone && <PhoneRow f={where} />}
        </div>
        {where.error && <Notice text={where.error} error />}
        <div className="au-safe">
          <b>{d.backTitle}</b>
          {d.backText}
        </div>
        {whole && pay === 0 && <p className="foot">{waits ? d.enoughSoon : d.enough}</p>}
        <div style={{ padding: "0 16px" }}>
          <button
            className="pill blue"
            disabled={pay === 0 || !me.phone}
            onClick={() => {
              haptic("medium");
              onPay({ santim: pay, upToSantim: coveredBy(hasSantim + waitingSantim + pay, pct) });
            }}
          >
            {d.pay(etb(pay))}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Picture 9b: where to send it, and the proof. */
export function DepositPayView({
  santim,
  upToSantim,
  auctionId,
  nav,
}: {
  santim: number;
  upToSantim: number;
  auctionId: string | null;
  nav: Nav;
}) {
  const page = useLoad(() => api<MyDeposit>("/deposit"), []);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  if (!page.data) return <Loading />;
  return <DepositPayForm {...page.data} {...{ santim, upToSantim, auctionId, nav }} />;
}

function DepositPayForm({
  santim,
  upToSantim,
  auctionId,
  methods,
  payTo,
  nav,
}: {
  santim: number;
  upToSantim: number;
  auctionId: string | null;
  methods: PayMethod[];
  payTo: PayTo;
  nav: Nav;
}) {
  const d = tdp();
  const w = t();
  const pay = useReceipt(methods, (f) => uploadTo("/deposit/receipt", f));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useLeaveGuard(pay.dirty);
  const send = async () => {
    setBusy(true);
    setError(null);
    haptic("medium");
    try {
      await api("/deposit", { body: { amountSantim: santim, auctionId, ...pay.body() } });
      hapticNotify("success");
      allowLeave();
      nav.back();
    } catch (err) {
      hapticNotify("error");
      setError(says(err));
      setBusy(false);
    }
  };
  const bad = error ?? pay.error;
  return (
    <div className="app" style={{ paddingBottom: 150 }}>
      <PageTitle text={d.payTitle} />
      <div className="dp-big">
        <b>{etb(santim)}</b>
        <span>{d.upTo(etb(upToSantim))}</span>
      </div>
      {bad && <Notice text={bad} error />}
      {methods.length === 0 ? (
        <Notice text={d.noPayTo} />
      ) : (
        <>
          <PayForm amountSantim={santim} methods={methods} payTo={payTo} {...pay.form} />
          <p className="foot">{d.payNote}</p>
          <div className="bar col">
            <button className="pill blue" disabled={!pay.ready || busy} onClick={() => void send()}>
              {busy ? w.loading : w.sendPayment(etb(santim))}
            </button>
            {!busy && pay.missing && <p>{pay.missing}</p>}
          </div>
        </>
      )}
    </div>
  );
}

const MOVE = {
  paid: { icon: "check", colour: "#2a78c0" },
  back: { icon: "cash", colour: "#ff9500" },
  kept: { icon: "again", colour: "#34c759" },
  lost: { icon: "gavel", colour: "#ff3b30" },
};

/** Picture 9c: one deposit for every auction, what is in use and what is free. */
export function MyDepositView({ me, setMe, nav }: { me: Me; setMe: (m: Me) => void; nav: Nav }) {
  const d = tdp();
  const page = useLoad(() => api<MyDeposit>("/deposit"), []);
  const [sheet, setSheet] = useState<null | "more" | "back">(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const x = page.data;
  if (!x) return <Loading />;
  const waiting = x.waiting.reduce((n, p) => n + p.santim, 0);
  const askBack = async () => {
    setBusy(true);
    setError(null);
    try {
      await api("/deposit/back", { body: {} });
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      setError(says(err));
    } finally {
      setBusy(false);
      setSheet(null);
      page.reload();
    }
  };
  const holdLine = (h: MyDeposit["holds"][number]) =>
    h.why === "mark"
      ? d.decides
      : h.why === "won"
        ? d.untilBought(etb(h.ofSantim))
        : d.forBid(etb(h.ofSantim));
  return (
    <div className="app">
      <PageTitle text={d.mine} />
      <div className="dp-big">
        <b>{etb(x.balanceSantim)}</b>
        {x.balanceSantim === 0 ? (
          <span>{d.none}</span>
        ) : (
          x.upToSantim > 0 && <span>{d.upTo(etb(x.upToSantim))}</span>
        )}
        {x.balanceSantim > 0 && (
          <div className="dp-meter" aria-hidden="true">
            <i style={{ width: `${Math.round((x.inUseSantim / x.balanceSantim) * 100)}%` }} />
          </div>
        )}
      </div>
      {error && <Notice text={error} error />}
      {x.goingBackSantim > 0 && <Notice text={d.goingBack(etb(x.goingBackSantim))} />}
      {x.balanceSantim > 0 && (
        <div className="dp-two">
          <div>
            <small>{d.inUse}</small>
            <b>{etb(x.inUseSantim)}</b>
          </div>
          <div>
            <small>{d.free}</small>
            <b>{etb(x.freeSantim)}</b>
          </div>
        </div>
      )}
      {x.holds.length > 0 && (
        <>
          <div className="gl">{d.inUseNow}</div>
          <div className="g">
            {x.holds.map((h, i) => (
              <button
                key={i}
                className="ci"
                disabled={!h.auctionId}
                onClick={() => h.auctionId && nav.go({ name: "auction", id: h.auctionId })}
              >
                <ItemThumb src={h.photoUrl} />
                <div className="m">
                  <div className="n">{h.name ?? d.anAuction}</div>
                  <div className="v">{holdLine(h)}</div>
                </div>
                <span className="au-tag gr">{amount(h.santim)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      <div className="g">
        {x.pct > 0 && (
          <Row
            icon="plus"
            colour="#2a78c0"
            label={x.balanceSantim > 0 ? d.more : d.title}
            onClick={() => setSheet("more")}
          />
        )}
        {x.balanceSantim > 0 && (
          <Row
            icon="cash"
            colour="#ff9500"
            label={d.sendBack}
            sub={x.freeSantim > 0 ? d.freeNow(etb(x.freeSantim)) : d.nothingFree}
            onClick={x.freeSantim > 0 && x.goingBackSantim === 0 ? () => setSheet("back") : undefined}
          />
        )}
      </div>
      {(x.waiting.length > 0 || x.moves.length > 0) && (
        <>
          <div className="gl">{d.before}</div>
          <div className="g">
            {x.waiting.map((p) => (
              <Row
                key={`w${p.id}`}
                icon="clock"
                colour="#8e8e93"
                label={d.waiting}
                sub={when(p.at)}
                value={amount(p.santim)}
              />
            ))}
            {x.moves.map((m) => (
              <Row
                key={m.id}
                {...MOVE[m.kind]}
                label={d.move[m.kind]!}
                sub={when(m.at)}
                value={`${m.santim < 0 ? "−" : "+"} ${amount(Math.abs(m.santim))}`}
              />
            ))}
          </div>
        </>
      )}
      {sheet === "more" && (
        <DepositSheet
          me={me}
          setMe={setMe}
          pct={x.pct}
          hasSantim={x.freeSantim}
          waitingSantim={waiting}
          startSantim={null}
          onClose={() => setSheet(null)}
          onPay={(p) => nav.go({ name: "depositPay", ...p, auctionId: null })}
        />
      )}
      {sheet === "back" && (
        <Ask
          text={d.backAsk(etb(x.freeSantim))}
          yes={d.yesBack}
          no={d.keepIt}
          busy={busy}
          onYes={() => void askBack()}
          onNo={() => setSheet(null)}
        />
      )}
    </div>
  );
}

/** Picture 9d: a shop without the badge pays for one auction, and sees how to get it for free. */
export function HostStep({
  code,
  item,
  auctions,
  pay,
  busy,
  error,
  onPay,
  onBack,
  nav,
}: {
  code: string;
  item: { name: string; photo: string | null; firstSantim: number };
  auctions: ShopAuctions;
  /** Kept by the page around it, so going back to change the auction loses nothing typed here. */
  pay: ReturnType<typeof useReceipt>;
  busy: boolean;
  error: string | null;
  onPay: (fee: { method: PayMethod; reference: string; receiptKey: string; amountSantim: number }) => void;
  onBack: () => void;
  nav: Nav;
}) {
  const d = tdp();
  const a = ta();
  const w = t();
  const byBadge = auctions.rules.freeVerified && !auctions.verified;
  // Only to show how far the badge is; without it the page still works.
  const badge = useLoad(
    () =>
      byBadge
        ? api<OwnerVerify>(`/manage/${encodeURIComponent(code)}/verify`).catch(() => null)
        : Promise.resolve(null),
    [code, byBadge],
  );
  const fee = auctions.feeSantim;
  const bad = error ?? pay.error;
  const rules = badge.data?.progress.rules ?? [];
  return (
    <div className="app own" style={{ paddingBottom: 190 }}>
      <PageTitle text={d.host} />
      <div className="g">
        <div className="ci">
          <ItemThumb src={item.photo} />
          <div className="m">
            <div className="n">{item.name}</div>
            <div className="v">{a.startsAt(etb(item.firstSantim))}</div>
          </div>
        </div>
      </div>
      {rules.length > 0 && (
        <>
          <div className="gl">{d.freeVerified}</div>
          <div className="g">
            {rules.map((r) => (
              <RuleRow key={r.key} r={r} />
            ))}
            <button className="it" onClick={() => nav.go({ name: "manageVerify", code })}>
              <span className="a-ink">{d.seeBadge}</span>
            </button>
          </div>
        </>
      )}
      <div className="gl">{rules.length > 0 ? d.orPay : d.payHost}</div>
      <div className="g">
        <Row icon="cash" colour="#2a78c0" label={d.hostFee} sub={d.hostFeeNote} value={etb(fee)} />
      </div>
      {bad && <Notice text={bad} error />}
      {auctions.methods.length === 0 ? (
        <Notice text={d.noHostPay} />
      ) : (
        <PayForm amountSantim={fee} methods={auctions.methods} payTo={auctions.payTo} {...pay.form} />
      )}
      <p className="foot">{d.hostBack}</p>
      <div className="bar col">
        <button
          className="pill blue"
          disabled={!pay.ready || busy}
          onClick={() => onPay({ ...pay.body(), amountSantim: fee })}
        >
          {busy ? w.loading : d.payAndStart(etb(fee))}
        </button>
        <button className="pill grey" disabled={busy} onClick={onBack}>
          {d.changeIt}
        </button>
      </div>
    </div>
  );
}

/** One deposit to send back: the number, what they paid, and "I sent it". */
export function AdminReturnView({ id, nav }: { id: number; nav: Nav }) {
  const d = tdp();
  const w = t();
  const path = `/admin/deposit-returns/${id}`;
  const page = useLoad(() => api<DepositReturn>(path), [path]);
  const [reference, setReference] = useState("");
  const [failing, setFailing] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const r = page.data;
  if (!r) return <Loading />;
  const send = async (body: { sent: true; reference: string } | { sent: false; note: string }) => {
    setBusy(true);
    setError(null);
    try {
      page.setData(await api<DepositReturn>(path, { body }));
      hapticNotify("success");
      setFailing(false);
    } catch (err) {
      hapticNotify("error");
      setError(says(err));
    } finally {
      setBusy(false);
    }
  };
  if (failing)
    return (
      <div className="app" style={{ paddingBottom: 190 }}>
        <PageTitle text={d.cantSend} />
        <p className="lead">{d.cantWhy}</p>
        <div className="g">
          <label className="it">
            <textarea
              value={note}
              rows={3}
              maxLength={300}
              aria-label={w.reasonLabel}
              placeholder={d.cantHint}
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
            onClick={() => void send({ sent: false, note: note.trim() })}
          >
            {busy ? w.loading : d.cantSend}
          </button>
          <button className="pill grey" disabled={busy} onClick={() => setFailing(false)}>
            {w.cancel}
          </button>
        </div>
      </div>
    );
  const open = r.status === "waiting";
  const line = (label: string, value: string) => (
    <div className="it kv">
      <span>{label}</span>
      <em style={{ userSelect: "all" }}>{value}</em>
    </div>
  );
  return (
    <div className="app" style={{ paddingBottom: open ? 190 : 40 }}>
      <PageTitle text={d.returnTitle} />
      <div className="dp-big">
        <b>{etb(r.santim)}</b>
        <span>{d.returnStatus[r.status]}</span>
      </div>
      {error && <Notice text={error} error />}
      <div className="g">
        <button className="it kv" onClick={() => nav.go({ name: "adminBuyer", id: r.userId })}>
          <span>{d.person}</span>
          <em>{r.name}</em>
          <Chev />
        </button>
        {line(d.sendTo, r.phone ?? "–")}
        {line(d.askedBack, when(r.at))}
        {r.reference && line(w.transactionNumber, r.reference)}
      </div>
      {r.note && <p className="foot">{r.note}</p>}
      {r.paid.length > 0 && (
        <>
          <div className="gl">{d.paidBefore}</div>
          <div className="g">
            {r.paid.map((p) => (
              <Row
                key={p.id}
                label={`${w.payMethod[p.method]} · ${p.reference}`}
                sub={when(p.at)}
                value={amount(p.amountSantim)}
                onClick={() => nav.go({ name: "adminPayment", id: p.id })}
              />
            ))}
          </div>
        </>
      )}
      {open && (
        <>
          <div className="fqs">
            <Field label={d.refLabel} htmlFor="return-ref">
              <input
                id="return-ref"
                className="fq-in"
                value={reference}
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                maxLength={40}
                placeholder={w.transactionHint}
                onChange={(e) => setReference(e.target.value)}
              />
            </Field>
          </div>
          <div className="bar col">
            <button
              className="pill blue"
              disabled={busy || !referenceOk(reference)}
              onClick={() => void send({ sent: true, reference: reference.trim() })}
            >
              {busy ? w.loading : d.sentIt}
            </button>
            <button className="pill grey" disabled={busy} onClick={() => setFailing(true)}>
              {d.cantSend}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

import { useState } from "react";
import type { Nav } from "../App";
import { localPhone } from "../lib/admin";
import { api, type Me } from "../lib/api";
import { useFormKey } from "../lib/form-key";
import { t } from "../lib/i18n";
import { tm } from "../lib/i18n-money";
import { allowLeave, useLeaveGuard } from "../lib/leave-guard";
import { useLoad } from "../lib/load";
import { amount, etb } from "../lib/money";
import {
  buyerBody,
  buyerReady,
  dayOnly,
  daysBetween,
  dueDay,
  noBuyer,
  type Buyer,
  type Due,
  type CreditData,
  type CreditMove,
  type CreditPerson,
  type PaidWith,
} from "../lib/owner";
import { addisToday } from "../lib/report-dates";
import { hapticNotify } from "../lib/telegram";
import { fromSantim, toSantim } from "../lib/variants";
import { Fab, Failed, Loading, Notice, PageTitle } from "./common";
import { Face } from "./Face";
import { Field } from "./FormParts";
import { AmountBox, Ask, BigNumber, Choices, Row, Seg } from "./MoneyParts";

const words = (e: unknown) => (e instanceof Error ? e.message : t().errSomething);
export function DuePicker({ value, onPick }: { value: Due; onPick: (d: Due) => void }) {
  const m = tm();
  return (
    <>
      <div className="gl">{m.payBackBy}</div>
      <div className="g">
        <Choices
          value={value}
          onPick={onPick}
          options={(["week", "two", "month", "none"] as const).map((id) => ({ id, label: m.dueIn[id] }))}
        />
      </div>
    </>
  );
}

export function BuyerPicker({
  people,
  value,
  onPick,
}: {
  people: CreditPerson[];
  value: Buyer;
  onPick: (b: Buyer) => void;
}) {
  const m = tm();
  const typed = value.name.trim().toLowerCase();
  const known = people
    .filter((p) => !typed || p.name.toLowerCase().includes(typed) || (p.phone ?? "").includes(typed))
    .slice(0, 5);
  return (
    <>
      <div className="gl">{m.buyer}</div>
      {value.id !== null ? (
        <div className="g">
          <div className="it tall">
            <Face p={{ id: value.id, name: value.name }} />
            <span>{value.name}</span>
            <button className="lnk" onClick={() => onPick(noBuyer)}>
              {m.change}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="fqs fq-tight">
            <Field label={m.buyerName} htmlFor="b-name">
              <input
                id="b-name"
                className="fq-in"
                autoComplete="off"
                maxLength={80}
                value={value.name}
                onChange={(e) => onPick({ ...value, name: e.target.value })}
              />
            </Field>
            <Field label={m.buyerPhone} optional htmlFor="b-phone">
              <input
                id="b-phone"
                className="fq-in"
                inputMode="tel"
                autoComplete="off"
                maxLength={20}
                placeholder="0911 23 45 67"
                value={value.phone}
                onChange={(e) => onPick({ ...value, phone: e.target.value })}
              />
            </Field>
          </div>
          {known.length > 0 && (
            <>
              <div className="gl">{m.inYourBook}</div>
              <div className="g">
                {known.map((p) => (
                  <Row
                    key={p.id}
                    left={<Face p={p} />}
                    label={p.name}
                    sub={p.phone ? localPhone(p.phone) : null}
                    value={p.owesSantim ? amount(p.owesSantim) : undefined}
                    onClick={() => onPick({ id: p.id, name: p.name, phone: "" })}
                  />
                ))}
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}

export function CreditView({ code, me, nav }: { code: string; me: Me; nav: Nav }) {
  const m = tm();
  const book = useLoad(() => api<CreditData>(`/manage/${code}/credit`), [code]);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const role = me.shops.find((s) => s.code === code)?.role;
  const canEdit = role === "owner" || role === "manager";
  if (book.error && !book.data) return <Failed text={book.error} retry={book.reload} />;
  const d = book.data;
  if (!d) return <Loading />;
  const today = addisToday();
  const late = d.people.filter((p) => p.lateSantim > 0);
  const waiting = d.people.filter((p) => p.owesSantim > 0 && p.lateSantim === 0);
  const clear = d.people.filter((p) => p.owesSantim === 0);
  const line = (p: CreditPerson, sub: string, tone?: "bad") => (
    <Row
      key={p.id}
      left={<Face p={p} />}
      label={p.name}
      sub={sub}
      value={p.owesSantim ? amount(p.owesSantim) : undefined}
      tone={tone}
      onClick={() => nav.go({ name: "manageCreditPerson", code, id: p.id })}
    />
  );
  const remind = async (p: CreditPerson) => {
    setBusy(true);
    setNote(null);
    try {
      await api(`/manage/${code}/credit/${p.id}/remind`, { method: "POST", body: {} });
      hapticNotify("success");
      setNote({ text: m.remindSent });
      book.reload();
    } catch (e) {
      hapticNotify("error");
      setNote({ text: words(e), error: true });
    } finally {
      setBusy(false);
    }
  };
  const one = late.length === 1 ? late[0]! : null;
  return (
    <div className="app own">
      <PageTitle text={m.creditBook} />
      <BigNumber
        label={m.peopleOwe}
        santim={d.owedSantim}
        sub={[
          m.nPeople(late.length + waiting.length),
          d.paidBackSantim ? m.paidBackMonth(amount(d.paidBackSantim)) : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      />
      {note && <Notice text={note.text} error={note.error} />}
      {late.length > 0 && (
        <>
          <div className="gl">{m.late}</div>
          <div className="g">
            {late.map((p) => line(p, m.daysLate(daysBetween(p.lateSince!, today)), "bad"))}
          </div>
          {one && (
            <div className="duo under">
              {canEdit && one.canRemind ? (
                <button className="pill grey" disabled={busy} onClick={() => void remind(one)}>
                  {m.remindName(one.name.split(" ")[0]!)}
                </button>
              ) : (
                one.phone && (
                  <a className="pill grey" href={`tel:${one.phone}`}>
                    {m.callName(one.name.split(" ")[0]!)}
                  </a>
                )
              )}
              <button
                className="pill blue"
                onClick={() => nav.go({ name: "manageCreditPerson", code, id: one.id, pay: true })}
              >
                {m.moneyReceived}
              </button>
            </div>
          )}
        </>
      )}
      {waiting.length > 0 && (
        <>
          <div className="gl">{m.notDueYet}</div>
          <div className="g">
            {waiting.map((p) => line(p, p.nextDue ? m.promised(dayOnly(p.nextDue)) : m.noPromise))}
          </div>
        </>
      )}
      <p className="foot">{d.people.length ? m.creditNote : m.noCredit}</p>
      {d.latest.length > 0 && (
        <>
          <div className="gl">{m.latest}</div>
          <div className="g">
            {d.latest.map((x) => (
              <Row
                key={x.id}
                label={x.kind === "paid" ? m.paidBackBy(x.name) : m.tookCredit(x.name)}
                value={`${x.kind === "paid" ? "+ " : ""}${amount(x.amountSantim)}`}
                tone={x.kind === "paid" ? "in" : undefined}
                onClick={() => nav.go({ name: "manageCreditPerson", code, id: x.personId })}
              />
            ))}
          </div>
        </>
      )}
      {clear.length > 0 && (
        <>
          <div className="gl">{m.settled}</div>
          <div className="g">{clear.slice(0, 100).map((p) => line(p, m.owesNothing))}</div>
        </>
      )}
      {canEdit && (
        <div className="g">
          <Row
            icon="doc"
            colour="#8e8e93"
            label={m.oldDebt}
            onClick={() => nav.go({ name: "manageCreditAdd", code })}
          />
        </div>
      )}
      <Fab label={m.onCredit} onClick={() => nav.go({ name: "manageSell", code, credit: true })} />
    </div>
  );
}

export function CreditPersonView({
  code,
  id,
  me,
  pay,
}: {
  code: string;
  id: number;
  me: Me;
  /** Opens with the payment form, from "Money received". */
  pay?: boolean;
}) {
  const m = tm();
  const w = t();
  const path = `/manage/${code}/credit/${id}`;
  const key = useFormKey();
  const page = useLoad(() => api<CreditPerson & { moves: CreditMove[] }>(path), [path]);
  const [paying, setPaying] = useState(pay === true);
  const [value, setValue] = useState("");
  const [paid, setPaid] = useState<PaidWith>("cash");
  const [open, setOpen] = useState<CreditMove | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const role = me.shops.find((s) => s.code === code)?.role;
  const canEdit = role === "owner" || role === "manager";
  useLeaveGuard(!busy && paying && value !== "");
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const p = page.data;
  if (!p) return <Loading />;
  const today = addisToday();
  const santim = toSantim(value);
  const act = async (run: () => Promise<CreditPerson & { moves: CreditMove[] }>, said?: string) => {
    setBusy(true);
    setNote(null);
    try {
      page.setData(await run());
      hapticNotify("success");
      setPaying(false);
      setValue("");
      if (said) setNote({ text: said });
    } catch (e) {
      hapticNotify("error");
      setNote({ text: words(e), error: true });
    } finally {
      setBusy(false);
      setOpen(null);
    }
  };
  const first = p.name.split(" ")[0]!;
  return (
    <div className="app own" style={{ paddingBottom: 110 }}>
      <PageTitle text={p.name} />
      <BigNumber
        label={p.owesSantim ? m.owes : m.owesNothing}
        santim={p.owesSantim}
        sub={
          p.lateSantim > 0 ? (
            <b className="down">
              {m.daysLate(daysBetween(p.lateSince!, today))} · {amount(p.lateSantim)}
            </b>
          ) : p.nextDue ? (
            m.promised(dayOnly(p.nextDue))
          ) : null
        }
      />
      {note && <Notice text={note.text} error={note.error} />}
      {paying && p.owesSantim > 0 ? (
        <>
          <div className="gl">{m.howMuchPaid}</div>
          <AmountBox label={m.howMuchPaid} value={value} onChange={setValue} focus />
          <div className="g">
            <button className="it" onClick={() => setValue(fromSantim(p.owesSantim))}>
              <span className="a-ink">{m.payAll}</span>
              <em>{amount(p.owesSantim)}</em>
            </button>
          </div>
          <div className="gl">{m.paidWith}</div>
          <Seg
            value={paid}
            onPick={setPaid}
            options={(["cash", "telebirr", "bank"] as const).map((x) => ({
              id: x,
              label: m.paidWithName[x]!,
            }))}
          />
        </>
      ) : (
        <>
          {p.phone && (
            <div className="g">
              <a className="it" href={`tel:${p.phone}`}>
                <span className="a-ink">{m.callName(first)}</span>
                <em>{localPhone(p.phone)}</em>
              </a>
              {canEdit && p.canRemind && (
                <button
                  className="it"
                  disabled={busy}
                  onClick={() =>
                    void act(() => api(`${path}/remind`, { method: "POST", body: {} }), m.remindSent)
                  }
                >
                  <span className="a-ink">{m.remindName(first)}</span>
                </button>
              )}
            </div>
          )}
          {p.owesSantim > 0 && p.remindedAt && !p.canRemind && (
            <p className="foot">
              {m.remindedOn(
                dayOnly(
                  new Date(p.remindedAt).toLocaleDateString("en-CA", { timeZone: "Africa/Addis_Ababa" }),
                ),
              )}
            </p>
          )}
          {p.moves.length > 0 && <div className="gl">{m.latest}</div>}
          {p.moves.length > 0 && (
            <div className="g">
              {p.moves.map((x) => (
                <Row
                  key={x.id}
                  label={x.kind === "paid" ? m.paidBack : m.tookGoods}
                  sub={[dayOnly(x.day), x.dueDay && m.promised(dayOnly(x.dueDay)), x.note]
                    .filter(Boolean)
                    .join(" · ")}
                  value={`${x.kind === "paid" ? "+ " : ""}${amount(x.amountSantim)}`}
                  tone={x.kind === "paid" ? "in" : undefined}
                  onClick={canEdit ? () => setOpen(x) : undefined}
                />
              ))}
            </div>
          )}
        </>
      )}
      {p.owesSantim > 0 && (
        <div className="bar col">
          {paying ? (
            <button
              className="pill blue"
              disabled={busy || santim === null}
              onClick={() =>
                void act(async () => {
                  const got = await api<CreditPerson & { moves: CreditMove[] }>(`${path}/paid`, {
                    body: key.with({ amountSantim: santim, paidWith: paid }),
                  });
                  key.done();
                  return got;
                })
              }
            >
              {busy ? w.loading : w.save}
            </button>
          ) : (
            <button className="pill blue" onClick={() => setPaying(true)}>
              {m.moneyReceived}
            </button>
          )}
        </div>
      )}
      {open && (
        <Ask
          text={`${open.kind === "paid" ? m.paidBack : m.tookGoods} · ${etb(open.amountSantim)}. ${
            open.saleId === null ? m.takeBackSure : m.takeBackSale
          }`}
          yes={m.takeBack}
          no={w.cancel}
          busy={busy}
          onNo={() => setOpen(null)}
          onYes={() =>
            void act(async () => {
              // A debt that came from a sale goes back with that sale, and its items with it.
              if (open.saleId !== null) {
                await api(`/manage/${code}/sales/${open.saleId}`, { method: "DELETE" });
                return api(path);
              }
              return api(`${path}/moves/${open.id}`, { method: "DELETE" });
            })
          }
        />
      )}
    </div>
  );
}

/** A debt from before the shop kept it here. */
export function CreditAddView({ code, nav }: { code: string; nav: Nav }) {
  const m = tm();
  const w = t();
  const book = useLoad(() => api<CreditData>(`/manage/${code}/credit`), [code]);
  const [value, setValue] = useState("");
  const [buyer, setBuyer] = useState<Buyer>(noBuyer);
  const [due, setDue] = useState<Due>("month");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useLeaveGuard(!busy && (value !== "" || buyer.name !== ""));
  const santim = toSantim(value);
  const key = useFormKey();
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/manage/${code}/credit`, {
        body: key.with({ person: buyerBody(buyer), amountSantim: santim, dueDay: dueDay(due) }),
      });
      hapticNotify("success");
      allowLeave();
      nav.back();
    } catch (e) {
      hapticNotify("error");
      setError(words(e));
      setBusy(false);
    }
  };
  return (
    <div className="app own" style={{ paddingBottom: 110 }}>
      <PageTitle text={m.oldDebt} />
      {error && <Notice text={error} error />}
      <AmountBox label={m.howMuch} value={value} onChange={setValue} focus />
      <p className="foot">{m.oldDebtNote}</p>
      <BuyerPicker people={book.data?.people ?? []} value={buyer} onPick={setBuyer} />
      <DuePicker value={due} onPick={setDue} />
      <div className="bar col">
        <button
          className="pill blue"
          disabled={busy || santim === null || !buyerReady(buyer)}
          onClick={() => void save()}
        >
          {busy ? w.loading : w.save}
        </button>
      </div>
    </div>
  );
}

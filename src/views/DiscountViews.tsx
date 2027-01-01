import { useState } from "react";
import type { Nav } from "../App";
import { api, type Me } from "../lib/api";
import { lastDay, endOfDay, offSays, type CodesPage, type DiscountCode } from "../lib/discounts";
import { t } from "../lib/i18n";
import { tc } from "../lib/i18n-channels";
import { tp } from "../lib/i18n-page";
import { allowLeave, useLeaveGuard } from "../lib/leave-guard";
import { useLoad } from "../lib/load";
import { amount } from "../lib/money";
import { addisToday } from "../lib/report-dates";
import { hapticNotify } from "../lib/telegram";
import { toSantim } from "../lib/variants";
import { Fab, Failed, Loading, Notice, PageTitle } from "./common";
import { Switch } from "./DeliveryView";
import { Field } from "./FormParts";
import { Ask, Seg } from "./MoneyParts";

const words = (e: unknown) => (e instanceof Error ? e.message : t().errSomething);

export function CodesView({ code, me, nav }: { code: string; me: Me; nav: Nav }) {
  const p = tp();
  const page = useLoad(() => api<CodesPage>(`/manage/${code}/discounts`), [code]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<DiscountCode | null>(null);
  const owner = me.shops.find((s) => s.code === code)?.role === "owner";
  const [now] = useState(() => Date.now());
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const d = page.data;
  if (!d) return <Loading />;
  const act = async (id: number, opts: { method: string; body?: unknown }) => {
    setBusy(true);
    setError(null);
    try {
      page.setData(await api<CodesPage>(`/manage/${code}/discounts/${id}`, opts));
      hapticNotify("success");
    } catch (e) {
      hapticNotify("error");
      setError(words(e));
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };
  const line = (c: DiscountCode) =>
    [
      offSays(c),
      c.followersOnly ? tc().onlyFollowers : null,
      c.minSantim ? p.forOrders(amount(c.minSantim)) : null,
      c.endsAt ? (Date.parse(c.endsAt) <= now ? p.ended : p.endsOn(lastDay(c.endsAt))) : null,
      c.maxUses !== null && c.uses >= c.maxUses ? p.usedUp : null,
    ]
      .filter(Boolean)
      .join(" · ");
  return (
    <div className="app own codes" style={{ paddingBottom: 110 }}>
      <PageTitle text={p.discountCodes} />
      {error && <Notice text={error} error />}
      {!d.tools && (
        <>
          <Notice text={p.codesPlanNote} />
          {owner && (
            <div className="g">
              <button className="it" onClick={() => nav.go({ name: "manageBilling", code })}>
                <span className="a-ink">{p.seePlans}</span>
              </button>
            </div>
          )}
        </>
      )}
      {d.codes.length === 0
        ? d.tools && <p className="empty">{p.noCodes}</p>
        : d.codes.map((c) => (
            <div className="g" key={c.id}>
              <div className="it tall">
                <span>
                  <b className="dcode">{c.code}</b>
                  <small className="sub">{line(c)}</small>
                </span>
                <Switch
                  on={c.active && d.tools}
                  label={c.code}
                  disabled={busy || !d.tools}
                  onChange={(active) => void act(c.id, { method: "PATCH", body: { active } })}
                />
              </div>
              <div className="it">
                <span className="soft">
                  {[p.nUses(c.uses, c.maxUses), c.givenSantim ? p.givenAway(amount(c.givenSantim)) : null]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                <button
                  className="lnk red"
                  aria-label={`${p.deleteCode}: ${c.code}`}
                  onClick={() => setAsking(c)}
                >
                  {p.remove}
                </button>
              </div>
            </div>
          ))}
      {d.tools && <Fab label={p.newCode} onClick={() => nav.go({ name: "manageCodeAdd", code })} />}
      {asking && (
        <Ask
          text={p.deleteCodeAsk(asking.code)}
          yes={p.deleteCode}
          no={p.keep}
          busy={busy}
          onYes={() => void act(asking.id, { method: "DELETE" })}
          onNo={() => setAsking(null)}
        />
      )}
    </div>
  );
}

const EMPTY = { code: "", off: "", min: "", ends: "", max: "" };

export function CodeAddView({ code, nav }: { code: string; nav: Nav }) {
  const p = tp();
  const [kind, setKind] = useState<"percent" | "amount">("percent");
  const [f, setF] = useState(EMPTY);
  const [once, setOnce] = useState(false);
  const [followers, setFollowers] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useLeaveGuard(!busy && JSON.stringify(f) !== JSON.stringify(EMPTY));
  const set = (k: keyof typeof EMPTY, v: string) => setF((x) => ({ ...x, [k]: v }));
  const save = async () => {
    const percent = kind === "percent" ? Number(f.off) : null;
    const amountSantim = kind === "amount" ? toSantim(f.off) : null;
    const minSantim = f.min.trim() ? toSantim(f.min) : 0;
    if ((kind === "percent" ? !Number.isInteger(percent) || !percent : !amountSantim) || minSantim === null)
      return setError(p.codeWrong);
    setBusy(true);
    setError(null);
    try {
      await api(`/manage/${code}/discounts`, {
        body: {
          code: f.code,
          percent,
          amountSantim,
          minSantim,
          endsAt: f.ends ? endOfDay(f.ends) : null,
          maxUses: f.max ? Number(f.max) : null,
          oncePerBuyer: once,
          followersOnly: followers,
        },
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
  const money = (v: string) => v.replace(/[^\d.,]/g, "");
  return (
    <div className="app own" style={{ paddingBottom: 120 }}>
      <PageTitle text={p.newCode} />
      {error && <Notice text={error} error />}
      <div className="fqs fq-tight">
        <Field label={p.code} htmlFor="d-code" hint={p.codeNote}>
          <input
            id="d-code"
            className="fq-in dcode"
            autoComplete="off"
            autoCapitalize="characters"
            value={f.code}
            maxLength={16}
            placeholder={p.codeHint}
            onChange={(e) => set("code", e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
          />
        </Field>
      </div>
      <div className="gl">{p.takesOff}</div>
      <Seg
        value={kind}
        onPick={(k) => {
          setKind(k);
          set("off", "");
        }}
        options={[
          { id: "percent", label: p.percent },
          { id: "amount", label: p.amount },
        ]}
      />
      <div className="g">
        <label className="it">
          <span>{kind === "percent" ? p.percent : p.amount}</span>
          <input
            className="numin"
            inputMode="decimal"
            value={f.off}
            placeholder={kind === "percent" ? "10" : "200"}
            maxLength={kind === "percent" ? 2 : 10}
            onChange={(e) =>
              set("off", kind === "percent" ? e.target.value.replace(/\D/g, "") : money(e.target.value))
            }
          />
          <em>{kind === "percent" ? "%" : "ETB"}</em>
        </label>
        <label className="it">
          <span>{p.smallestOrder}</span>
          <input
            className="numin"
            inputMode="decimal"
            value={f.min}
            placeholder={p.noLimit}
            maxLength={10}
            onChange={(e) => set("min", money(e.target.value))}
          />
          {f.min && <em>ETB</em>}
        </label>
        <label className="it">
          <span>{p.ends}</span>
          {!f.ends && <em>{p.noLimit}</em>}
          <input
            className={`daybox${f.ends ? "" : " empty"}`}
            type="date"
            aria-label={p.ends}
            min={addisToday()}
            value={f.ends}
            onChange={(e) => set("ends", e.target.value)}
          />
        </label>
        <label className="it">
          <span>{p.howMany}</span>
          <input
            className="numin"
            inputMode="numeric"
            value={f.max}
            placeholder={p.noLimit}
            maxLength={6}
            onChange={(e) => set("max", e.target.value.replace(/\D/g, ""))}
          />
        </label>
        <div className="it">
          <span>{p.once}</span>
          <Switch on={once} label={p.once} onChange={setOnce} />
        </div>
        <div className="it">
          <span>{tc().onlyFollowers}</span>
          <Switch on={followers} label={tc().onlyFollowers} onChange={setFollowers} />
        </div>
      </div>
      <div className="bar">
        <button
          className="pill blue"
          disabled={busy || f.code.length < 3 || !f.off}
          onClick={() => void save()}
        >
          {busy ? p.saving : p.save}
        </button>
      </div>
    </div>
  );
}

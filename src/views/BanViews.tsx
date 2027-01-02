import { useState } from "react";
import type { Nav } from "../App";
import { api } from "../lib/api";
import {
  areaNames,
  BAN_AREAS,
  flagName,
  type AdminAuctions,
  type Ban,
  type BanArea,
  type BanFlag,
  type BanReason,
  type BanRules,
  type Mark,
  type MyBan,
} from "../lib/auctions";
import { countdown, soonAt } from "../lib/clock";
import { t } from "../lib/i18n";
import { ta } from "../lib/i18n-auctions";
import { tdp } from "../lib/i18n-deposit";
import { shortWhen } from "../lib/admin";
import { useLoad, useRefresh } from "../lib/load";
import { etb } from "../lib/money";
import { useNow } from "../lib/now";
import { hapticNotify } from "../lib/telegram";
import { PersonDot } from "./AuctionViews";
import { Failed, ItemThumb, Loading, NeedLetters, Notice, PageTitle } from "./common";
import { Switch } from "./DeliveryView";
import { Ask, Row, Seg } from "./MoneyParts";

const says = (err: unknown) => (err instanceof Error ? err.message : t().errSomething);
const untilWords = (until: string | null) => (until ? ta().until(soonAt(until)) : ta().forEver);

/** In Settings: what this person can't do for now, and why. Nothing when they have no ban. */
export function MyBans({ nav }: { nav: Nav }) {
  const a = ta();
  const page = useLoad(() => api<{ bans: MyBan[] }>("/me/bans").catch(() => null), []);
  if (!page.data?.bans.length) return null;
  return (
    <>
      <div className="gl">{a.notAllowed}</div>
      <div className="g">
        {page.data.bans.map((b) => (
          <Row
            key={b.id}
            icon="block"
            colour="#ff3b30"
            label={areaNames(b.areas)}
            sub={[a.why[b.reason], b.note, untilWords(b.until)].filter(Boolean).join(" · ")}
          />
        ))}
        <Row icon="help" colour="#34c759" label={t().help} onClick={() => nav.go({ name: "help" })} />
      </div>
      <p className="foot">{a.askHelp}</p>
    </>
  );
}

interface Decide {
  flags: BanFlag[];
  marks: Mark[];
  rules: BanRules;
  canBan: boolean;
  canDecide: boolean;
}
interface BanPage {
  bans: Ban[];
  more: boolean;
  rules: BanRules;
  canChange: boolean;
}
type Tab = "decide" | "on" | "over";

/** One number in a list of rules, saved when the box is left. */
function RuleRow({
  label,
  value,
  unit,
  disabled,
  onSave,
}: {
  label: string;
  value: number;
  unit: string;
  disabled: boolean;
  onSave: (n: number) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  return (
    <label className="it">
      <span>{label}</span>
      <input
        className="au-in"
        inputMode="numeric"
        value={text ?? String(value)}
        disabled={disabled}
        maxLength={5}
        onChange={(e) => setText(e.target.value.replace(/\D/g, ""))}
        onBlur={() => {
          const n = text === null || text === "" ? value : Number(text);
          setText(null);
          if (n !== value) onSave(n);
        }}
      />
      <em>{unit}</em>
    </label>
  );
}

/** Who is banned from what, what waits for a person to decide, and the rules. */
export function AdminBansView({
  nav,
  user,
  shop,
  title,
}: {
  nav: Nav;
  user?: number;
  shop?: number;
  title?: string;
}) {
  const a = ta();
  const w = t();
  const one = user !== undefined || shop !== undefined;
  const [tab, setTab] = useState<Tab>(one ? "on" : "decide");
  const [before, setBefore] = useState<number | null>(null);
  const [old, setOld] = useState<Ban[]>([]);
  const decide = useLoad(() => (one ? Promise.resolve(null) : api<Decide>("/admin/bans/decide")), [one]);
  const bans = useLoad(async () => {
    const q = new URLSearchParams();
    if (tab === "over") q.set("over", "1");
    if (user !== undefined) q.set("user", String(user));
    if (shop !== undefined) q.set("shop", String(shop));
    if (before) q.set("before", String(before));
    return api<BanPage>(`/admin/bans?${q}`);
  }, [tab, before, user, shop]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [keeping, setKeeping] = useState<Mark | null>(null);
  const run = async (path: string, body: object, method: "POST" | "PUT" = "POST") => {
    setBusy(true);
    setError(null);
    try {
      await api(path, { method, body });
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      setError(says(err));
    } finally {
      setBusy(false);
      decide.reload();
      bans.reload();
    }
  };
  const d = decide.data;
  const b = bans.data;
  if ((decide.error && !d && !one) || (bans.error && !b))
    return <Failed text={(decide.error ?? bans.error)!} retry={decide.error ? decide.reload : bans.reload} />;
  if (!b || (!one && !d)) return <Loading />;
  const rows = [...old, ...b.bans.filter((x) => !old.some((y) => y.id === x.id))];
  const rule = (k: keyof BanRules, label: string, unit: string) => (
    <RuleRow
      label={label}
      value={b.rules[k]}
      unit={unit}
      disabled={!b.canChange || busy}
      onSave={(n) => void run("/admin/bans/rules", { [k]: n }, "PUT")}
    />
  );
  return (
    <div className="app wide">
      <PageTitle text={title ?? a.bans} />
      {!one && (
        <Seg
          value={tab}
          onPick={(next: Tab) => {
            setOld([]);
            setBefore(null);
            setTab(next);
          }}
          options={[
            {
              id: "decide",
              label: `${a.decide}${d!.flags.length + d!.marks.length ? ` · ${d!.flags.length + d!.marks.length}` : ""}`,
            },
            { id: "on", label: a.banned },
            { id: "over", label: a.over },
          ]}
        />
      )}
      {error && <Notice text={error} error />}
      {tab === "decide" && d ? (
        <>
          {d.flags.length + d.marks.length === 0 && <p className="empty">{a.nothingToDecide}</p>}
          {d.flags.map((f) => (
            <div key={`f${f.id}`}>
              <div className="g">
                <Row
                  icon="warn"
                  colour="#ff3b30"
                  label={flagName(f.kind, f.area)}
                  sub={`${a.area[f.area]} · ${shortWhen(f.at)}`}
                />
                {f.userId !== null && (
                  <Row
                    left={<PersonDot name={f.name ?? "?"} />}
                    label={f.name ?? `#${f.userId}`}
                    onClick={() => nav.go({ name: "adminBuyer", id: f.userId! })}
                  />
                )}
                {f.shopId !== null && (
                  <Row
                    icon="shop"
                    colour="#2a78c0"
                    label={f.shop ?? `#${f.shopId}`}
                    onClick={() => nav.go({ name: "adminShop", id: f.shopId! })}
                  />
                )}
                {f.about.startsWith("auction:") && (
                  <Row
                    icon="gavel"
                    colour="#ff9500"
                    label={a.auctions}
                    onClick={() => nav.go({ name: "adminAuctions" })}
                  />
                )}
              </div>
              {d.canDecide && (
                <div className="au-two">
                  {d.canBan && (
                    <button
                      className="pill grey danger"
                      disabled={busy}
                      onClick={() =>
                        nav.go({
                          name: "adminBan",
                          flag: f.id,
                          area: f.area,
                          person: f.userId !== null ? (f.name ?? `#${f.userId}`) : undefined,
                          shopName: f.shopId !== null ? (f.shop ?? `#${f.shopId}`) : undefined,
                          days: d.rules.cheatDays,
                        })
                      }
                    >
                      {a.ban}
                    </button>
                  )}
                  <button
                    className="pill grey"
                    disabled={busy}
                    onClick={() => void run(`/admin/flags/${f.id}`, { fine: true })}
                  >
                    {a.itsFine}
                  </button>
                </div>
              )}
            </div>
          ))}
          {d.marks.map((m) => (
            <div key={`m${m.id}`}>
              <div className="g">
                <Row
                  left={<PersonDot name={m.name ?? "?"} />}
                  label={m.name ?? `#${m.userId}`}
                  sub={`${a.strikeWhy[m.why] ?? m.why} · ${m.shop} · ${shortWhen(m.at)}`}
                  onClick={() => nav.go({ name: "adminBuyer", id: m.userId })}
                />
                {m.depositSantim > 0 && (
                  <Row
                    icon="cash"
                    colour="#ff9500"
                    label={tdp().depositHeld(etb(m.depositSantim))}
                    sub={m.counted ? tdp().onlyDeposit : null}
                  />
                )}
              </div>
              {d.canDecide && (
                <div className="au-two">
                  <button
                    className="pill grey danger"
                    disabled={busy}
                    onClick={() =>
                      m.depositSantim > 0
                        ? setKeeping(m)
                        : void run(`/admin/strikes/${m.id}`, { counts: true })
                    }
                  >
                    {m.counted ? tdp().keepDeposit : a.counts}
                  </button>
                  <button
                    className="pill grey"
                    disabled={busy}
                    onClick={() => void run(`/admin/strikes/${m.id}`, { counts: false })}
                  >
                    {m.counted ? tdp().giveBack : a.doesntCount}
                  </button>
                </div>
              )}
            </div>
          ))}
          {keeping && (
            <Ask
              text={tdp().keepAsk(etb(keeping.depositSantim), keeping.name ?? `#${keeping.userId}`)}
              yes={tdp().yesKeep}
              no={tdp().notNow}
              busy={busy}
              onYes={() =>
                void run(`/admin/strikes/${keeping.id}`, { counts: true }).then(() => setKeeping(null))
              }
              onNo={() => setKeeping(null)}
            />
          )}
          <div className="gl">{a.rules}</div>
          <div className="g nt">
            {rule("noBuyTimes", a.noBuyTimes, "")}
            {rule("noBuyDays", a.noBuyDays, w.daysWord.toLowerCase())}
            {rule("cheatDays", a.cheatDays, w.daysWord.toLowerCase())}
          </div>
          <p className="foot">{a.daysHint}</p>
        </>
      ) : rows.length === 0 ? (
        <p className="empty">{a.noBans}</p>
      ) : (
        <div className="g">
          {rows.map((x) => (
            <Row
              key={x.id}
              left={<PersonDot name={x.name ?? "?"} />}
              label={x.name ?? x.phone ?? "?"}
              sub={[
                areaNames(x.areas),
                a.why[x.reason],
                x.note,
                x.over && x.liftedAt ? `${a.over} ${shortWhen(x.liftedAt)}` : untilWords(x.until),
                x.by ? a.by(x.by) : a.bySystem,
              ]
                .filter(Boolean)
                .join(" · ")}
              onClick={b.canChange && !x.over ? () => nav.go({ name: "adminBanChange", ban: x }) : undefined}
            />
          ))}
          {b.more && (
            <button
              className="it"
              onClick={() => {
                setOld(rows);
                setBefore(rows.at(-1)!.id);
              }}
            >
              <span className="a-ink">{w.showMore}</span>
            </button>
          )}
        </div>
      )}
      {one && b.canChange && (
        <div style={{ padding: "0 16px 20px" }}>
          <button
            className="pill grey danger"
            onClick={() =>
              nav.go({
                name: "adminBan",
                user,
                shop,
                person: user !== undefined ? title : undefined,
                shopName: shop !== undefined ? title : undefined,
                days: b.rules.cheatDays,
              })
            }
          >
            {a.ban}
          </button>
        </div>
      )}
    </div>
  );
}

/** A new ban: who, from what, how long and why. From a warning, it also closes the warning. */
export function AdminBanView({
  nav,
  user,
  shop,
  flag,
  area,
  person,
  shopName,
  days: suggested,
}: {
  nav: Nav;
  user?: number;
  shop?: number;
  flag?: number;
  area?: BanArea;
  person?: string;
  shopName?: string;
  days: number;
}) {
  const a = ta();
  const w = t();
  const [who, setWho] = useState<"person" | "shop">(person ? "person" : "shop");
  const [areas, setAreas] = useState<BanArea[]>(area ? [area] : [...BAN_AREAS]);
  const [reason, setReason] = useState<BanReason>("cheating");
  const [days, setDays] = useState(String(suggested));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    const rest = { areas, days: Number(days), note: note.trim() };
    try {
      if (flag) await api(`/admin/flags/${flag}`, { body: { fine: false, who, ...rest } });
      else
        await api("/admin/bans", {
          body: { ...(who === "person" ? { userId: user } : { shopId: shop }), reason, ...rest },
        });
      hapticNotify("success");
      nav.back();
    } catch (err) {
      hapticNotify("error");
      setError(says(err));
      setBusy(false);
    }
  };
  return (
    <div className="app" style={{ paddingBottom: 130 }}>
      <PageTitle text={`${a.ban}: ${(who === "person" ? person : shopName) ?? ""}`} />
      {error && <Notice text={error} error />}
      {person && shopName && (
        <Seg
          value={who}
          onPick={setWho}
          options={[
            { id: "person", label: a.banPerson },
            { id: "shop", label: a.banShop },
          ]}
        />
      )}
      <div className="gl">{a.covers}</div>
      <div className="g">
        {BAN_AREAS.map((x) => (
          <div className="it" key={x}>
            <span>{a.area[x]}</span>
            <Switch
              on={areas.includes(x)}
              label={a.area[x]!}
              onChange={(on) => setAreas(on ? [...areas, x] : areas.filter((y) => y !== x))}
            />
          </div>
        ))}
      </div>
      {!flag && (
        <div className="g">
          {(["cheating", "no_buy", "other"] as const).map((r) => (
            <button key={r} className="it" aria-pressed={r === reason} onClick={() => setReason(r)}>
              <span>{a.why[r]}</span>
              {r === reason && <em className="a-ink">✓</em>}
            </button>
          ))}
        </div>
      )}
      <LengthAndNote days={days} setDays={setDays} note={note} setNote={setNote} label={a.noteLabel} />
      <div className="bar">
        <button
          className="pill red"
          disabled={busy || !areas.length || days === "" || note.trim().length < 5}
          onClick={() => void save()}
        >
          {busy ? w.loading : a.ban}
        </button>
      </div>
    </div>
  );
}

function LengthAndNote({
  days,
  setDays,
  note,
  setNote,
  label,
}: {
  days: string;
  setDays: (v: string) => void;
  note: string;
  setNote: (v: string) => void;
  label: string;
}) {
  const a = ta();
  return (
    <>
      <div className="g">
        <label className="it">
          <span>{a.howLong}</span>
          <input
            className="au-in"
            inputMode="numeric"
            value={days}
            maxLength={5}
            onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))}
          />
          <em>{t().daysWord.toLowerCase()}</em>
        </label>
      </div>
      <p className="foot">{a.daysHint}</p>
      <div className="gl">{label}</div>
      <div className="g">
        <label className="it">
          <textarea
            value={note}
            rows={3}
            maxLength={300}
            aria-label={label}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
      </div>
      <NeedLetters text={note} min={5} />
      <p className="foot">{a.noteNote}</p>
    </>
  );
}

/** A ban that is running: another length, or lifted. */
export function AdminBanChangeView({ ban, nav }: { ban: Ban; nav: Nav }) {
  const a = ta();
  const w = t();
  const now = useNow(60_000);
  const left = ban.until ? Math.max(1, Math.ceil((Date.parse(ban.until) - now) / 86_400_000)) : 0;
  const [days, setDays] = useState(String(left));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (lift: boolean) => {
    setBusy(true);
    setError(null);
    try {
      if (lift) await api(`/admin/bans/${ban.id}/lift`, { body: { note: note.trim() } });
      else
        await api(`/admin/bans/${ban.id}`, {
          method: "PUT",
          body: { days: Number(days), note: note.trim() },
        });
      hapticNotify("success");
      nav.back();
    } catch (err) {
      hapticNotify("error");
      setError(says(err));
      setBusy(false);
    }
  };
  const short = note.trim().length < 5;
  return (
    <div className="app" style={{ paddingBottom: 190 }}>
      <PageTitle text={ban.name ?? a.bans} />
      {error && <Notice text={error} error />}
      <div className="g">
        <Row label={areaNames(ban.areas)} sub={[a.why[ban.reason], ban.note].filter(Boolean).join(" · ")} />
        <Row label={untilWords(ban.until)} />
      </div>
      <LengthAndNote days={days} setDays={setDays} note={note} setNote={setNote} label={a.noteLabel} />
      <div className="bar col">
        <button
          className="pill blue"
          disabled={busy || short || days === ""}
          onClick={() => void send(false)}
        >
          {w.save}
        </button>
        <button className="pill grey" disabled={busy || short} onClick={() => void send(true)}>
          {a.lift}
        </button>
      </div>
    </div>
  );
}

/** Picture 8e: auctions that look wrong, and everything running. */
export function AdminAuctionsView({ nav }: { nav: Nav }) {
  const a = ta();
  const w = t();
  const now = useNow(1000);
  const [tab, setTab] = useState<"check" | "running">("check");
  const page = useLoad(() => api<AdminAuctions>(`/admin/auctions?tab=${tab}`), [tab]);
  useRefresh(page.reload, 20_000);
  const [stopping, setStopping] = useState<{ number: number; name: string } | null>(null);
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const d = page.data;
  if (!d) return <Loading />;
  const act = async (run: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await run();
      hapticNotify("success");
      setStopping(null);
      setWhy("");
    } catch (err) {
      hapticNotify("error");
      setError(says(err));
    } finally {
      setBusy(false);
      page.reload();
    }
  };
  if (stopping)
    return (
      <div className="app" style={{ paddingBottom: 190 }}>
        <PageTitle text={`${a.stopShort}: ${stopping.name}`} />
        <p className="lead">{a.stopWhy}</p>
        <div className="g">
          <label className="it">
            <textarea
              value={why}
              rows={3}
              maxLength={300}
              aria-label={a.reason}
              onChange={(e) => setWhy(e.target.value)}
            />
          </label>
        </div>
        <NeedLetters text={why} min={5} />
        {error && <Notice text={error} error />}
        <div className="bar col">
          <button
            className="pill red"
            disabled={busy || why.trim().length < 5}
            onClick={() =>
              void act(() => api(`/admin/auctions/${stopping.number}/stop`, { body: { reason: why.trim() } }))
            }
          >
            {a.stopIt}
          </button>
          <button className="pill grey" disabled={busy} onClick={() => setStopping(null)}>
            {w.cancel}
          </button>
        </div>
      </div>
    );
  return (
    <div className="app wide">
      <PageTitle text={a.auctions} />
      <Seg
        value={tab}
        onPick={setTab}
        options={[
          { id: "check", label: a.toCheck(d.check) },
          { id: "running", label: a.runningN(d.running) },
        ]}
      />
      {error && <Notice text={error} error />}
      {d.auctions.length === 0 && (
        <p className="empty">{tab === "check" ? a.nothingToCheck : a.noAuctions}</p>
      )}
      {d.auctions.map((x) => (
        <div key={x.id}>
          <div className="g">
            <button className="ci" onClick={() => nav.go({ name: "auction", id: x.id })}>
              <ItemThumb src={x.photoUrl} type={x.shop.type} />
              <div className="m">
                <div className="n">{x.name}</div>
                <div className="v">
                  {[
                    x.shop.name,
                    etb(x.priceSantim ?? x.firstSantim),
                    a.bids(x.bids),
                    x.status === "open"
                      ? countdown(Date.parse(x.endsAt) - now)
                      : (a.state[x.status] ?? x.status),
                  ].join(" · ")}
                </div>
              </div>
            </button>
            {x.flags.map((f) => (
              <Row
                key={f.id}
                icon="warn"
                colour="#ff3b30"
                label={flagName(f.kind)}
                sub={f.name}
                onClick={f.userId !== null ? () => nav.go({ name: "adminBuyer", id: f.userId! }) : undefined}
              />
            ))}
          </div>
          {d.canDecide && (
            <div className="au-two">
              {["open", "checking"].includes(x.status) && (
                <button
                  className="pill grey danger"
                  disabled={busy}
                  onClick={() => setStopping({ number: x.number, name: x.name })}
                >
                  {a.stopShort}
                </button>
              )}
              {x.flags.length > 0 && (
                <button
                  className="pill grey"
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      for (const f of x.flags) await api(`/admin/flags/${f.id}`, { body: { fine: true } });
                    })
                  }
                >
                  {a.itsFine}
                </button>
              )}
            </div>
          )}
        </div>
      ))}
      <div className="g">
        <Row icon="block" colour="#ff3b30" label={a.bans} onClick={() => nav.go({ name: "adminBans" })} />
      </div>
      <div className="gl">{a.rules}</div>
      <div className="g nt">
        <RuleRow
          label={a.longest}
          value={d.rules.maxDays}
          unit={w.daysWord.toLowerCase()}
          disabled={!d.canChange || busy}
          onSave={(maxDays) =>
            void act(() => api("/admin/auctions/rules", { method: "PUT", body: { maxDays } }))
          }
        />
        <RuleRow
          label={a.finishTime}
          value={d.rules.finishHours}
          unit={a.hours(2).replace(/^2 /, "")}
          disabled={!d.canChange || busy}
          onSave={(finishHours) =>
            void act(() => api("/admin/auctions/rules", { method: "PUT", body: { finishHours } }))
          }
        />
        <RuleRow
          label={tdp().percent}
          value={d.rules.depositPct}
          unit="%"
          disabled={!d.canChange || busy}
          onSave={(depositPct) =>
            void act(() => api("/admin/auctions/rules", { method: "PUT", body: { depositPct } }))
          }
        />
        <RuleRow
          label={tdp().feeRule}
          value={Math.round(d.rules.hostFeeSantim / 100)}
          unit="ETB"
          disabled={!d.canChange || busy}
          onSave={(n) =>
            void act(() => api("/admin/auctions/rules", { method: "PUT", body: { hostFeeSantim: n * 100 } }))
          }
        />
        <div className="it">
          <span>{tdp().freeRule}</span>
          <Switch
            on={d.rules.freeVerified}
            label={tdp().freeRule}
            disabled={!d.canChange || busy}
            onChange={(freeVerified) =>
              void act(() => api("/admin/auctions/rules", { method: "PUT", body: { freeVerified } }))
            }
          />
        </div>
      </div>
      <p className="foot">{tdp().rulesNote}</p>
    </div>
  );
}

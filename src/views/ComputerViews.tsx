import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Nav, Route } from "../App";
import { Icon } from "../components/Icon";
import { YeneMark } from "../components/YeneMark";
import { api, ApiError, type Me } from "../lib/api";
import { pageOf, pageRoute, pagesFor } from "../lib/computer";
import { language, LANGUAGES, setLanguage, t } from "../lib/i18n";
import { td } from "../lib/i18n-desk";
import { initials } from "../lib/initials";
import { stepTime, useLoad, useRefresh } from "../lib/load";
import { closeApp, hapticNotify, isInTelegram } from "../lib/telegram";
import { Center, Failed, Loading, Notice, PageTitle } from "./common";

const words = (e: unknown) => (e instanceof Error ? e.message : t().errSomething);

// ── Signing in, on the computer ─────────────────────────────

interface Code {
  secret: string;
  number: number;
  qr: string;
  seconds: number;
}

/** yenestore.net/manage before signing in: a code to scan, and the number to tap on the phone. */
export function ComputerSignIn({
  out,
  onIn,
}: {
  /** They were signed in until just now. */
  out: boolean;
  onIn: (token: string, me: Me) => void;
}) {
  const [, again] = useState(0);
  const d = td();
  const code = useLoad(() => api<Code>("/computer", { method: "POST", body: {} }), []);
  const [over, setOver] = useState<string | null>(null);
  const done = useRef(onIn);
  useEffect(() => {
    done.current = onIn;
  });
  const secret = code.data?.secret;
  useEffect(() => {
    if (!secret) return;
    let alive = true;
    let timer = 0;
    const ask = async () => {
      try {
        const r = await api<{ state: "waiting" | "over" | "ready"; token: string; me: Me }>(
          "/computer/check",
          { body: { secret } },
        );
        if (!alive) return;
        if (r.state === "ready") return done.current(r.token, r.me);
        if (r.state === "over") return setOver(secret);
      } catch {
        // A dropped connection: asked again below.
      }
      if (alive) timer = window.setTimeout(() => void ask(), 2000);
    };
    timer = window.setTimeout(() => void ask(), 2000);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [secret]);
  const ended = over !== null && over === secret;
  return (
    <div className="pc-in">
      <header>
        <YeneMark size={40} label="Yene Store" />
        <nav>
          {LANGUAGES.map((l) => (
            <button
              key={l.id}
              className={language() === l.id ? "on" : ""}
              onClick={() => {
                setLanguage(l.id);
                again((n) => n + 1);
              }}
            >
              {l.name}
            </button>
          ))}
        </nav>
      </header>
      <main>
        <h1>{d.signInTitle}</h1>
        {out && <p className="pc-out">{d.signedOut}</p>}
        <div className="pc-card">
          <div className={`pc-qr${ended ? " over" : ""}`}>
            {code.data && <img src={code.data.qr} alt="" />}
            {(ended || (code.error && !code.data)) && (
              <div>
                <p>{ended ? d.codeOver : code.error}</p>
                <button
                  className="pc-b main"
                  onClick={() => {
                    setOver(null);
                    code.reload();
                  }}
                >
                  {d.newCode}
                </button>
              </div>
            )}
          </div>
          <ol>
            <li>{d.step1}</li>
            <li>{d.step2}</li>
            <li>
              {d.step3}
              <b>{code.data && !ended ? code.data.number : "–"}</b>
            </li>
          </ol>
        </div>
        <p className="pc-note" role="status">
          {code.data && !ended ? d.waiting : ""}
        </p>
        <p className="pc-note">{d.signInNote}</p>
      </main>
    </div>
  );
}

// ── On the phone ─────────────────────────────────────────────

/** Opened by the scanned code: which computer, and which of three numbers it shows. */
export function ComputerApproveView({ code, nav }: { code: string; nav: Nav }) {
  const d = td();
  const asked = useLoad(() => api<{ device: string; numbers: number[] }>(`/computer/${code}`), [code]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [device, setDevice] = useState<string | null>(null);
  const leave = () => (isInTelegram() ? closeApp() : nav.backTo({ name: "home" }));
  if (device)
    return (
      <Center
        title={d.approved}
        text={d.approvedText(device)}
        action={{ label: t().closeApp, onClick: leave }}
      />
    );
  if (error) return <Center title={error} action={{ label: t().closeApp, onClick: leave }} />;
  if (asked.error && !asked.data) return <Failed text={asked.error} retry={asked.reload} />;
  if (!asked.data) return <Loading />;
  const pick = async (number: number) => {
    setBusy(true);
    try {
      const r = await api<{ device: string }>(`/computer/${code}/approve`, { body: { number } });
      hapticNotify("success");
      setDevice(r.device);
    } catch (e) {
      hapticNotify("error");
      setError(words(e));
    }
  };
  return (
    <div className="app own">
      <PageTitle text={d.approveTitle} />
      <div className="pc-ask">
        <div className="tile" style={{ background: "#2a78c0" }}>
          <Icon name="device" size={30} />
        </div>
        <h1>{d.approveAsk(asked.data.device)}</h1>
        <p>{d.approveWhich}</p>
        <div className="pc-nums">
          {asked.data.numbers.map((n) => (
            <button key={n} disabled={busy} onClick={() => void pick(n)}>
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="notice warn">{d.approveWarn}</div>
      <div className="g">
        <button className="it" disabled={busy} onClick={leave}>
          <span style={{ color: "var(--red)", textAlign: "center" }}>{d.notMe}</span>
        </button>
      </div>
    </div>
  );
}

/** Settings → Computers: how to open the computer version, and who is signed in now. */
export function ComputersView() {
  const d = td();
  const list = useLoad(
    () => api<{ computers: Array<{ id: number; device: string; since: string }> }>("/computers"),
    [],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;
  if (!list.data) return <Loading />;
  const end = async (id?: number) => {
    setBusy(true);
    setError(null);
    try {
      await api(`/computers${id ? `/${id}` : ""}`, { method: "DELETE" });
      hapticNotify("success");
      list.reload();
    } catch (e) {
      hapticNotify("error");
      setError(words(e));
    } finally {
      setBusy(false);
    }
  };
  const on = list.data.computers;
  return (
    <div className="app own">
      <PageTitle text={d.computers} />
      {error && <Notice text={error} error />}
      <div className="g">
        <div className="it">
          <div className="tile" style={{ background: "#2a78c0" }}>
            <Icon name="device" size={18} />
          </div>
          <span className="pc-addr">yenestore.net/manage</span>
        </div>
      </div>
      <p className="foot">{d.computersHow}</p>
      <div className="gl">{d.computers}</div>
      <div className="g">
        {on.length === 0 && (
          <div className="it">
            <span className="dim">{d.computersNone}</span>
          </div>
        )}
        {on.map((c) => (
          <div className="it tall" key={c.id}>
            <span>
              {c.device}
              <small className="sub">{d.signedInAt(stepTime(c.since))}</small>
            </span>
            <button className="lnk red" disabled={busy} onClick={() => void end(c.id)}>
              {d.signOut}
            </button>
          </div>
        ))}
        {on.length > 1 && (
          <button className="it" disabled={busy} onClick={() => void end()}>
            <span style={{ color: "var(--red)" }}>{d.signOutAll}</span>
          </button>
        )}
      </div>
      <p className="foot">{d.computersNote}</p>
    </div>
  );
}

// ── The side menu around every page ──────────────────────────

const ICONS = {
  home: "home",
  orders: "list",
  products: "box",
  money: "cash",
  credit: "book",
  customers: "people",
  page: "camera",
  codes: "tag",
  settings: "sliders",
} as const;

export interface Counts {
  orders: number;
  products: number;
  credit: number;
  customers: number;
}

export function DeskFrame({
  me,
  code,
  stack,
  nav,
  ask,
  onShop,
  onOut,
  children,
}: {
  me: Me;
  code: string;
  stack: Route[];
  nav: Nav;
  ask: boolean;
  onShop: (code: string) => void;
  onOut: () => void;
  children: ReactNode;
}) {
  const d = td();
  const shop = me.shops.find((s) => s.code === code);
  const [open, setOpen] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const counts = useLoad(
    () =>
      api<Counts>(`/manage/${code}/counts`).then(
        (c) => {
          setBlocked(null);
          return c;
        },
        (e: unknown) => {
          // The shop's plan doesn't have the computer version: said once, in place of every page.
          if (e instanceof ApiError && e.code === "plan_limit") setBlocked(code);
          throw e;
        },
      ),
    [code],
  );
  useRefresh(counts.reload, 60_000);
  // Changing something on a page and leaving it brings the numbers up to date.
  const depth = `${stack.length}:${stack[stack.length - 1]?.name}`;
  const reload = useRef(counts.reload);
  useEffect(() => {
    reload.current = counts.reload;
  });
  useEffect(() => reload.current(), [depth]);
  if (!shop) return <Center brand title={d.noShops} action={{ label: d.signOut, onClick: onOut }} />;
  const here = pageOf(stack);
  const number = (key: string) => {
    const n = counts.data?.[key as keyof Counts];
    return n ? <em>{n}</em> : null;
  };
  return (
    <div className="pc">
      <aside className="pc-side">
        <button
          className="pc-who"
          aria-expanded={open}
          disabled={me.shops.length < 2}
          onClick={() => setOpen((o) => !o)}
        >
          <i className={shop.logoUrl ? "pic" : ""}>
            {shop.logoUrl ? <img src={shop.logoUrl} alt="" /> : initials(shop.name)}
          </i>
          <span>
            {shop.name}
            <small>{d.role[shop.role as keyof typeof d.role]}</small>
          </span>
          {me.shops.length > 1 && <Icon name="chev" size={15} />}
        </button>
        {open && (
          <div className="pc-shops" role="group" aria-label={d.otherShops}>
            {me.shops
              .filter((s) => s.code !== code)
              .map((s) => (
                <button
                  key={s.code}
                  onClick={() => {
                    setOpen(false);
                    onShop(s.code);
                  }}
                >
                  {s.name}
                </button>
              ))}
          </div>
        )}
        <nav>
          {pagesFor(shop.role).map((key) => (
            <button
              key={key}
              className={key === here ? "on" : ""}
              aria-current={key === here ? "page" : undefined}
              onClick={() => nav.backTo(pageRoute(key, code))}
            >
              <Icon name={ICONS[key]} size={20} />
              <span>{d.menu[key === "orders" && ask ? "requests" : key]}</span>
              {number(key)}
            </button>
          ))}
        </nav>
        <button className="pc-bye" onClick={onOut}>
          {d.signOut}
        </button>
      </aside>
      <div className="pc-main">
        {blocked === code ? <Center title={d.planTitle} text={d.planText} /> : children}
      </div>
      <p className="pc-narrow">{d.narrow}</p>
    </div>
  );
}

/** A page's big title with its buttons on the right. */
export function DeskHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="pc-head">
      <h1>{title}</h1>
      {children}
    </div>
  );
}

export function DeskButton({
  label,
  main,
  disabled,
  onClick,
}: {
  label: string;
  main?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button className={`pc-b${main ? " main" : ""}`} disabled={disabled} onClick={onClick}>
      {label}
    </button>
  );
}

/** A window over the page, closed with its button, Escape, or a click beside it. */
export function DeskDialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = box.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={box}
      className="pc-dialog"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === box.current && onClose()}
    >
      <div>
        <h2>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

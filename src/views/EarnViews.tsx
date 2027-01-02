import { useRef, useState, type ReactNode } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { localPhone } from "../lib/admin";
import { api, type ManageProductRow, type Me } from "../lib/api";
import { shortDay, type EarnPage, type MyEarnings, type MyPayout, type PayPage } from "../lib/deals";
import { t } from "../lib/i18n";
import { tds } from "../lib/i18n-deals";
import { initials } from "../lib/initials";
import { allowLeave, useLeaveGuard } from "../lib/leave-guard";
import { useLoad, useOffFeatures, when } from "../lib/load";
import { amount, etb } from "../lib/money";
import { sharePhone } from "../lib/phone";
import { uploadDealReceipt } from "../lib/photo";
import { shareCard } from "../lib/share";
import { copyText } from "../lib/telebirr";
import { haptic, hapticNotify } from "../lib/telegram";
import { Failed, ItemThumb, Loading, Notice, PageTitle, Toast } from "./common";
import { Sheet } from "./DealsViews";
import { Switch } from "./DeliveryView";
import { ShopCircle } from "./MarketViews";
import { Row } from "./MoneyParts";

/**
 * Share and earn, as design-renders-2027-01-01-six/4-earn.png draws it. The shop pays the person
 * itself, by Telebirr: these pages only say how much, to whom, and whether it arrived.
 */

const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : t().errSomething);
const COLOURS = ["#ff9500", "#5856d6", "#34c759", "#2a78c0", "#af52de", "#ff2d55"];
const colourOf = (n: number) => COLOURS[n % COLOURS.length]!;

function Person({ name, n }: { name: string; n: number }) {
  return (
    <div className="tile av" style={{ background: colourOf(n) }}>
      {initials(name)}
    </div>
  );
}

// ── The sheet on an item ─────────────────────────────────────

/** "Earn ETB 60": what they get, how it works, then sharing. Asks for what is missing first. */
export function EarnSheet({
  code,
  shopName,
  item,
  earnSantim,
  me,
  setMe,
  onClose,
}: {
  code: string;
  shopName: string;
  item: { publicId: string; name: string; priceSantim: number };
  earnSantim: number;
  me: Me;
  setMe: (m: Me) => void;
  onClose: () => void;
}) {
  const d = tds();
  const payout = useLoad(() => api<MyPayout>("/me/payout"), []);
  const [number, setNumber] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean | null>(null);
  const p = payout.data;
  const run = async (what: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    haptic();
    try {
      await what();
    } catch (e) {
      hapticNotify("error");
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const link = async () =>
    (await api<{ link: string }>(`/shops/${code}/products/${item.publicId}/earn`, { method: "POST" })).link;
  const phone = () =>
    run(async () => {
      const r = await sharePhone(me);
      if (!r) return;
      if ("error" in r) return setError(r.error);
      setMe(r.me);
      payout.reload();
    });
  const save = () =>
    run(async () => {
      const telebirr = number ?? localPhone(p?.phone);
      payout.setData(await api<MyPayout>("/me/payout", { method: "PUT", body: { telebirr } }));
    });
  const steps: Array<[string, string | null]> = [
    [d.how1, null],
    [d.how2, d.how2Sub],
    [d.how3(shopName), d.how3Sub],
  ];
  return (
    <Sheet title={d.earn(etb(earnSantim))} sub={d.earnEach} onClose={onClose}>
      <div className="g how">
        {steps.map(([a, b], i) => (
          <Row key={a} left={<i className="num">{i + 1}</i>} label={a} sub={b} />
        ))}
      </div>
      {(error ?? payout.error) && <Notice text={(error ?? payout.error)!} error />}
      {!p ? (
        !payout.error && <p className="empty">{t().loading}</p>
      ) : p.banned ? (
        <Notice text={d.earnBanned} />
      ) : !p.phone ? (
        <>
          <p className="gl tight">{d.sharePhoneFirst}</p>
          <div className="earn-acts">
            <button className="pill blue" disabled={busy} onClick={() => void phone()}>
              {busy ? t().loading : d.sharePhone}
            </button>
          </div>
        </>
      ) : !p.telebirr ? (
        <>
          <NumberBox value={number ?? localPhone(p.phone)} onChange={setNumber} />
          <div className="earn-acts">
            <button className="pill blue" disabled={busy} onClick={() => void save()}>
              {busy ? t().loading : d.goOn}
            </button>
          </div>
        </>
      ) : (
        <div className="earn-acts">
          <button
            className="pill blue"
            disabled={busy}
            onClick={() =>
              void run(async () =>
                shareCard(
                  { kind: "earn", code, productId: item.publicId },
                  await link(),
                  d.shareItemSay(item.name, etb(item.priceSantim), shopName),
                ),
              )
            }
          >
            {d.shareTelegram}
          </button>
          <button
            className="pill at"
            disabled={busy}
            onClick={() => void run(async () => setCopied(await copyText(await link())))}
          >
            {copied === null ? d.copyLink : copied ? d.linkCopied : d.notCopied}
          </button>
        </div>
      )}
    </Sheet>
  );
}

function NumberBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const d = tds();
  return (
    <>
      <div className="g">
        <div className="it">
          <label htmlFor="earn-tb">{d.yourTelebirr}</label>
          <input
            id="earn-tb"
            inputMode="tel"
            autoComplete="tel"
            value={value}
            maxLength={20}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
      </div>
      <p className="gl tight">{d.yourTelebirrNote}</p>
    </>
  );
}

// ── My earnings ──────────────────────────────────────────────

export function MyEarningsView({ nav }: { nav: Nav }) {
  const d = tds();
  const page = useLoad(() => api<MyEarnings>("/me/earnings"), []);
  const [open, setOpen] = useState<MyEarnings["saidPaid"][number] | null>(null);
  const [number, setNumber] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const p = page.data;
  if (page.error && !p) return <Failed text={page.error} retry={page.reload} />;
  const answer = async (id: number, got: boolean) => {
    setBusy(true);
    setError(null);
    haptic();
    try {
      page.setData(await api<MyEarnings>(`/me/earnings/payouts/${id}`, { body: { got } }));
      hapticNotify("success");
      setOpen(null);
    } catch (e) {
      hapticNotify("error");
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const payout = await api<MyPayout>("/me/payout", { method: "PUT", body: { telebirr: number } });
      page.setData({ ...p!, payout });
      hapticNotify("success");
      setNumber(null);
    } catch (e) {
      hapticNotify("error");
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const paidWhen = (iso: string) => (shortDay(iso) === shortDay(p!.now) ? d.today : shortDay(iso));
  return (
    <div className="app own">
      <PageTitle text={d.myEarnings} />
      {!p ? (
        <Loading />
      ) : (
        <>
          <div className="stats two">
            <div>
              <b>{etb(p.toBePaidSantim)}</b>
              <small>{d.toBePaid}</small>
            </div>
            <div>
              <b>{etb(p.notReadySantim)}</b>
              <small>{d.notReady}</small>
            </div>
          </div>
          {p.payout.banned ? <Notice text={d.earnBanned} /> : !p.on ? <Notice text={d.shareOff} /> : null}
          {error && !open && number === null && <Notice text={error} error />}
          {(p.shops.length > 0 || p.saidPaid.length > 0) && (
            <>
              <div className="gl">{d.shopsOwe}</div>
              <div className="g">
                {p.saidPaid.map((x) => (
                  <div className="it tall" key={x.id}>
                    <ShopCircle shop={x.shop} size={38} />
                    <button className="said" onClick={() => setOpen(x)}>
                      <span>
                        {x.shop.name}
                        <small className="sub">
                          {d.saysPaid(etb(x.amountSantim))} · {paidWhen(x.saidAt)}
                        </small>
                      </span>
                    </button>
                    <button className="minipill" disabled={busy} onClick={() => void answer(x.id, true)}>
                      {d.gotIt}
                    </button>
                  </div>
                ))}
                {p.shops.map((s) => (
                  <Row
                    key={s.code}
                    left={<ShopCircle shop={s} size={38} />}
                    label={s.name}
                    sub={[
                      d.nDelivered(s.orders),
                      d.by(shortDay(s.payBy)),
                      Date.parse(s.payBy) < Date.parse(p.now) ? d.late : null,
                      s.closed ? d.closedShop : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    value={etb(s.amountSantim)}
                    onClick={s.closed ? undefined : () => nav.go({ name: "shop", code: s.code })}
                  />
                ))}
              </div>
            </>
          )}
          <div className="gl">{d.whatShared}</div>
          {p.items.length === 0 ? (
            <p className="empty">{d.noShared}</p>
          ) : (
            <div className="g">
              {p.items.map((i) => (
                <Row
                  key={`${i.code}/${i.publicId}`}
                  left={<ItemThumb src={i.photo} type={i.shopType} />}
                  label={i.name}
                  sub={[
                    d.nOpened(i.opened),
                    i.delivered || !i.onWay ? d.nDelivered(i.delivered) : null,
                    i.onWay ? d.nOnWay(i.onWay) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  value={etb(i.amountSantim)}
                  onClick={() => nav.go({ name: "product", code: i.code, id: i.publicId, from: "market" })}
                />
              ))}
            </div>
          )}
          <div className="g">
            <Row
              icon="phone"
              colour="#34c759"
              label={d.yourTelebirr}
              value={p.payout.telebirr ? localPhone(p.payout.telebirr) : "–"}
              onClick={() => setNumber(localPhone(p.payout.telebirr ?? p.payout.phone))}
            />
          </div>
          <p className="gl tight">
            {d.earningsNote} {p.paidSantim > 0 && d.paidSoFar(etb(p.paidSantim))}
          </p>
        </>
      )}
      {number !== null && (
        <Sheet
          title={d.yourTelebirr}
          onClose={() => {
            setNumber(null);
            setError(null);
          }}
        >
          {error && <Notice text={error} error />}
          <NumberBox value={number} onChange={setNumber} />
          <div className="earn-acts">
            <button className="pill blue" disabled={busy} onClick={() => void save()}>
              {busy ? d.saving : d.save}
            </button>
          </div>
        </Sheet>
      )}
      {open && (
        <Sheet
          title={d.didItArrive(etb(open.amountSantim), open.shop.name)}
          onClose={() => {
            setOpen(null);
            setError(null);
          }}
        >
          {error && <Notice text={error} error />}
          {open.hasReceipt && (
            <div className="g">
              <Row
                icon="camera"
                colour="#8e8e93"
                label={d.seeReceipt}
                onClick={() => nav.go({ name: "myEarningsReceipt", id: open.id })}
              />
            </div>
          )}
          <div className="earn-acts">
            <button className="pill blue" disabled={busy} onClick={() => void answer(open.id, true)}>
              {d.gotIt}
            </button>
            <button
              className="pill grey red-text"
              disabled={busy}
              onClick={() => void answer(open.id, false)}
            >
              {d.notGot}
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

// ── The shop ─────────────────────────────────────────────────

export function ShareEarnView({ code, nav, tabs }: { code: string; nav: Nav; tabs: ReactNode }) {
  const d = tds();
  const page = useLoad(() => api<EarnPage>(`/manage/${code}/earn`), [code]);
  const [percent, setPercent] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const p = page.data;
  if (page.error && !p) return <Failed text={page.error} retry={page.reload} />;
  if (!p) return <Loading />;
  const can = p.on && p.allowed && p.takesOrders;
  const put = async (
    change: Partial<{ active: boolean; percent: number; everything: boolean; items: string[] }>,
  ) => {
    setBusy(true);
    setError(null);
    try {
      page.setData(
        await api<EarnPage>(`/manage/${code}/earn`, {
          method: "PUT",
          body: {
            active: p.active,
            percent: p.percent,
            everything: p.everything,
            items: p.items.map((i) => i.publicId),
            ...change,
          },
        }),
      );
      hapticNotify("success");
      setPercent(null);
      return true;
    } catch (e) {
      hapticNotify("error");
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  if (picking)
    return (
      <ItemsPick
        code={code}
        p={p}
        busy={busy}
        error={error}
        onDone={async (everything, items) => {
          if (await put({ everything, items })) setPicking(false);
        }}
        onClose={() => setPicking(false)}
      />
    );
  const typed = percent === null ? p.percent : Number(percent);
  const good = Number.isInteger(typed) && typed >= 1 && typed <= 50;
  const ex = p.example;
  const earn = ex && good ? Math.floor((ex.priceSantim * typed) / 100) : 0;
  return (
    <div className="app own">
      <PageTitle text={d.shareEarn} />
      {!p.takesOrders ? (
        <Notice text={d.asksOnly} />
      ) : !p.on ? (
        <Notice text={d.earnSwitchOff} />
      ) : !p.allowed ? (
        <>
          <Notice text={d.earnPlan} />
          <div className="g">
            <button className="it" onClick={() => nav.go({ name: "manageBilling", code })}>
              <span className="a-ink">{d.seePlans}</span>
            </button>
          </div>
        </>
      ) : p.stoppedAt ? (
        <Notice text={d.stopped(p.payWithinDays)} error />
      ) : null}
      {error && <Notice text={error} error />}
      <div className="g">
        <div className="it tall">
          <span>
            {d.letShare}
            <small className="sub">{d.letShareNote}</small>
          </span>
          <Switch
            on={p.active}
            label={d.letShare}
            disabled={busy || (!can && !p.active)}
            onChange={(active) => void put({ active })}
          />
        </div>
      </div>
      <div className="g nt">
        <div className="it">
          <span>{d.theyEarn}</span>
          {percent !== null && percent !== String(p.percent) && (
            <button
              className="minipill"
              disabled={busy || !good}
              onClick={() => void put({ percent: Number(percent) })}
            >
              {d.save}
            </button>
          )}
          <div className="inbox-w">
            <input
              className="inbox"
              inputMode="numeric"
              aria-label={d.theyEarn}
              value={percent ?? String(p.percent)}
              maxLength={2}
              disabled={busy || !can}
              onChange={(e) => setPercent(e.target.value.replace(/\D/g, ""))}
            />
            <i>%</i>
          </div>
        </div>
        <Row
          label={d.items}
          value={p.everything ? d.allItems : d.nItems(p.items.length)}
          onClick={can && !busy ? () => setPicking(true) : undefined}
        />
      </div>
      {ex && good && (
        <p className="gl tight">
          {d.exampleSay(
            ex.name,
            etb(earn),
            ex.costSantim !== null && ex.priceSantim - ex.costSantim - earn > 0
              ? etb(ex.priceSantim - ex.costSantim - earn)
              : null,
          )}
        </p>
      )}
      <div className="gl">{d.toPay}</div>
      {p.toPay.length === 0 ? (
        <p className="empty">{d.nobodyToPay}</p>
      ) : (
        <div className="g">
          {p.toPay.map((x) => (
            <Row
              key={x.ref}
              left={<Person name={x.name} n={x.ref} />}
              label={x.name}
              sub={[
                d.nDelivered(x.orders),
                d.by(shortDay(x.payBy)),
                Date.parse(x.payBy) < Date.parse(p.now) ? d.late : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              value={etb(x.amountSantim)}
              onClick={() => nav.go({ name: "manageEarnPay", code, ref: x.ref })}
            />
          ))}
        </div>
      )}
      {p.payouts.length > 0 && (
        <>
          <div className="gl">{d.waitingAnswers}</div>
          <div className="g">
            {p.payouts.map((x) => (
              <Row
                key={x.id}
                left={<Person name={x.name} n={x.id} />}
                label={x.name}
                sub={`${x.answer ? d.answer[x.answer] : d.noAnswer} · ${shortDay(x.saidAt)}`}
                value={etb(x.amountSantim)}
                tone={x.answer === "no" ? "bad" : undefined}
              />
            ))}
          </div>
        </>
      )}
      <div className="gl">{d.thisMonth}</div>
      <div className="stats">
        <div>
          <b>{p.month.orders}</b>
          <small>{d.mOrders}</small>
        </div>
        <div>
          <b>{p.month.people}</b>
          <small>{d.mPeople}</small>
        </div>
        <div>
          <b>{amount(p.month.toPaySantim)}</b>
          <small>{d.mToPay}</small>
        </div>
      </div>
      {tabs}
    </div>
  );
}

/** All items, or only the ticked ones. */
function ItemsPick({
  code,
  p,
  busy,
  error,
  onDone,
  onClose,
}: {
  code: string;
  p: EarnPage;
  busy: boolean;
  error: string | null;
  onDone: (everything: boolean, items: string[]) => Promise<void>;
  onClose: () => void;
}) {
  const d = tds();
  const [all, setAll] = useState(p.everything);
  const [ids, setIds] = useState(new Set(p.items.map((i) => i.publicId)));
  const list = useLoad(
    () => api<{ products: ManageProductRow[] }>(`/manage/${code}/products?status=active`),
    [code],
  );
  // Ticked items that aren't on sale now stay in the list, so they can be taken out too.
  const shown = [
    ...p.items.filter((i) => !list.data?.products.some((x) => x.publicId === i.publicId)),
    ...(list.data?.products ?? []),
  ];
  const tick = (id: string) => {
    haptic();
    const next = new Set(ids);
    if (!next.delete(id)) next.add(id);
    setIds(next);
  };
  return (
    <div className="app own" style={{ paddingBottom: 120 }}>
      <PageTitle text={d.items} />
      {error && <Notice text={error} error />}
      <div className="g nt">
        {(
          [
            [true, d.allItemsNote],
            [false, d.chosenItems],
          ] as const
        ).map(([v, label]) => (
          <button className="it" key={String(v)} aria-pressed={all === v} onClick={() => setAll(v)}>
            <span>{label}</span>
            {all === v && <i className="tick on">{<Icon name="check" size={15} stroke={2.8} />}</i>}
          </button>
        ))}
      </div>
      {!all &&
        (list.error ? (
          <Failed text={list.error} retry={list.reload} />
        ) : !list.data ? (
          <Loading />
        ) : (
          <div className="g picks">
            {shown.map((i) => (
              <button
                className="it tall"
                key={i.publicId}
                role="checkbox"
                aria-checked={ids.has(i.publicId)}
                onClick={() => tick(i.publicId)}
              >
                <i className={`tick${ids.has(i.publicId) ? " on" : ""}`}>
                  {ids.has(i.publicId) && <Icon name="check" size={15} stroke={2.8} />}
                </i>
                <ItemThumb src={i.photo} />
                <span>{i.name}</span>
              </button>
            ))}
          </div>
        ))}
      <div className="g">
        <button className="it" disabled={busy} onClick={onClose}>
          <span className="a-ink">{d.cancel}</span>
        </button>
      </div>
      <div className="bar">
        <button
          className="pill blue"
          disabled={busy || (!all && ids.size === 0)}
          onClick={() => void onDone(all, [...ids])}
        >
          {busy ? d.saving : d.save}
        </button>
      </div>
    </div>
  );
}

/** Paying one person: their Telebirr number, an optional receipt, and "I have paid". */
export function EarnPayView({ code, refId, nav }: { code: string; refId: number; nav: Nav }) {
  const d = tds();
  const page = useLoad(() => api<PayPage>(`/manage/${code}/earn/pay/${refId}`), [code, refId]);
  const file = useRef<HTMLInputElement>(null);
  const [receipt, setReceipt] = useState<{ key: string; preview: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  useLeaveGuard(!busy && receipt !== null);
  const p = page.data;
  if (page.error && !p) return <Failed text={page.error} retry={page.reload} />;
  if (!p) return <Loading />;
  const pick = async (f: File) => {
    setUploading(true);
    setError(null);
    try {
      setReceipt(await uploadDealReceipt(code, f));
      hapticNotify("success");
    } catch (e) {
      hapticNotify("error");
      setError(errorText(e));
    } finally {
      setUploading(false);
    }
  };
  const paid = async () => {
    setBusy(true);
    setError(null);
    haptic("medium");
    try {
      await api(`/manage/${code}/earn/pay/${refId}`, {
        // The amount they were shown: when more became due meanwhile, the server says so.
        body: { amountSantim: p.amountSantim, receiptKey: receipt?.key ?? null },
      });
      hapticNotify("success");
      allowLeave();
      nav.back();
    } catch (e) {
      hapticNotify("error");
      setError(errorText(e));
      setBusy(false);
      page.reload();
    }
  };
  return (
    <div className="app own" style={{ paddingBottom: 120 }}>
      <PageTitle text={d.pay(p.name)} />
      <div className="payone">
        <b>{etb(p.amountSantim)}</b>
        <small>
          {d.linesSay(p.lines)}, {d.deliveredWord}
        </small>
      </div>
      {error && <Notice text={error} error />}
      <div className="g">
        <div className="it tall">
          <div className="tile" style={{ background: "#34c759" }}>
            <Icon name="phone" size={18} />
          </div>
          <span>
            {d.telebirr}
            <small className="sub" style={{ userSelect: "all" }}>
              {p.telebirr ? localPhone(p.telebirr) : d.noNumber}
            </small>
          </span>
          {p.telebirr && (
            <button
              className="minipill"
              onClick={() =>
                void copyText(localPhone(p.telebirr).replace(/\s/g, "")).then((ok) => {
                  haptic();
                  setToast(ok ? d.copied : d.notCopied);
                })
              }
            >
              {d.copy}
            </button>
          )}
        </div>
        <Row
          icon="camera"
          colour="#8e8e93"
          label={d.receipt}
          sub={uploading ? t().uploading : receipt ? d.receiptAdded : d.optional}
          value={receipt ? <img className="rcpt" src={receipt.preview} alt="" /> : undefined}
          onClick={() => file.current?.click()}
        />
      </div>
      <p className="gl tight">{d.payNote(p.name)}</p>
      <div className="notice warn">{d.payLate(p.payWithinDays)}</div>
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
          disabled={busy || uploading || !p.telebirr || p.amountSantim <= 0}
          onClick={() => void paid()}
        >
          {busy ? t().loading : d.iHavePaid}
        </button>
      </div>
      {toast && <Toast text={toast} onDone={() => setToast(null)} />}
    </div>
  );
}

// ── The team ─────────────────────────────────────────────────

interface LatePage {
  late: Array<{
    shop: { id: number; code: string; name: string };
    people: number;
    amountSantim: number;
    payBy: string;
  }>;
  denied: Array<{
    id: number;
    amountSantim: number;
    deniedAt: string;
    shop: { id: number; code: string; name: string };
  }>;
}

/** Shops that didn't pay people in time, and payments people say never arrived. */
export function AdminEarnView({ nav, tabs }: { nav: Nav; tabs: ReactNode }) {
  const d = tds();
  const off = useOffFeatures().has("share_earn");
  const page = useLoad(() => api<LatePage>("/admin/earn"), []);
  const p = page.data;
  if (page.error && !p) return <Failed text={page.error} retry={page.reload} />;
  return (
    <div className="app own">
      <PageTitle text={d.shareEarn} />
      {off && <Notice text={d.earnSwitchOff} />}
      {!p ? (
        <Loading />
      ) : (
        <>
          <div className="gl">{d.lateShops}</div>
          {p.late.length === 0 ? (
            <p className="empty">{d.noneHere}</p>
          ) : (
            <div className="g">
              {p.late.map((x) => (
                <Row
                  key={x.shop.id}
                  left={<Person name={x.shop.name} n={x.shop.id} />}
                  label={x.shop.name}
                  sub={`${d.nPeople(x.people)} · ${d.since(shortDay(x.payBy))}`}
                  value={etb(x.amountSantim)}
                  tone="bad"
                  onClick={() => nav.go({ name: "adminShop", id: x.shop.id })}
                />
              ))}
            </div>
          )}
          <div className="gl">{d.deniedPays}</div>
          {p.denied.length === 0 ? (
            <p className="empty">{d.noneHere}</p>
          ) : (
            <div className="g">
              {p.denied.map((x) => (
                <Row
                  key={x.id}
                  left={<Person name={x.shop.name} n={x.shop.id} />}
                  label={x.shop.name}
                  sub={when(x.deniedAt)}
                  value={etb(x.amountSantim)}
                  onClick={() => nav.go({ name: "adminShop", id: x.shop.id })}
                />
              ))}
            </div>
          )}
        </>
      )}
      {tabs}
    </div>
  );
}

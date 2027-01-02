import { useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { api, ApiError, type Me, type Product } from "../lib/api";
import {
  personColour,
  type GroupFull,
  type GroupOffer,
  type ItemExtras,
  type MyGroup,
  type ShopGroups,
} from "../lib/auctions";
import { clockGap, countdown, leftWords, soonAt } from "../lib/clock";
import { t } from "../lib/i18n";
import { ta } from "../lib/i18n-auctions";
import { initials } from "../lib/initials";
import { useLoad, useRefresh } from "../lib/load";
import { amount, etb } from "../lib/money";
import { useNow } from "../lib/now";
import type { StockData } from "../lib/owner";
import { shareCard } from "../lib/share";
import { askToMessage, haptic, hapticNotify } from "../lib/telegram";
import { useWhere } from "../lib/where";
import type { Extras } from "../lib/extras";
import { fromSantim, toSantim } from "../lib/variants";
import { PersonDot } from "./AuctionViews";
import { Chev, Fab, Failed, ItemThumb, Loading, Notice, PageTitle } from "./common";
import { Switch } from "./DeliveryView";
import { Ask, Choices, Row } from "./MoneyParts";
import { PickItem, PlanLocked } from "./ShopAuctionViews";
import { WherePart } from "./WherePart";

const says = (err: unknown) => (err instanceof Error ? err.message : t().errSomething);

/** Picture 2a: alone or together, and the groups that wait for people. */
export function TogetherPart({
  extras,
  code,
  id,
  variant,
  nav,
}: {
  extras: NonNullable<Extras>;
  code: string;
  id: string;
  variant: { id: number; priceSantim: number; normalSantim?: number };
  nav: Nav;
}) {
  const a = ta();
  const now = useNow(1000) + extras.gap;
  const [all, setAll] = useState(false);
  const { together: g, auction } = extras;
  // The group's price comes off the normal one; where a deal is as cheap alone, it isn't offered.
  const normal = variant.normalSantim ?? variant.priceSantim;
  const cheaper = (off: number) => normal - off < variant.priceSantim;
  const groups =
    g?.groups.filter((x) => Date.parse(x.endsAt) > now && x.left > 0 && (x.mine || cheaper(x.offSantim))) ??
    [];
  return (
    <>
      {auction && Date.parse(auction.endsAt) > now && (
        <div className="g">
          <Row
            icon="gavel"
            colour="#ff9500"
            label={a.inAuction}
            sub={`${etb(auction.priceSantim ?? auction.firstSantim)} · ${countdown(Date.parse(auction.endsAt) - now)}`}
            onClick={() => nav.go({ name: "auction", id: auction.id })}
          />
        </div>
      )}
      {g?.offer && cheaper(g.offer.offSantim) && (
        <div className="au-opt">
          <div>
            <small>{a.alone}</small>
            <b>{etb(variant.priceSantim)}</b>
          </div>
          <div className="s">
            <small>
              <Icon name="people" size={17} stroke={2} />
              {a.nTogether(g.offer.people)}
            </small>
            <b>{etb(normal - g.offer.offSantim)}</b>
            <em>{a.youSave(etb(variant.priceSantim - (normal - g.offer.offSantim)))}</em>
          </div>
        </div>
      )}
      {groups.length > 0 && (
        <>
          <div className="sh">
            <b>{a.joinAGroup}</b>
            {groups.length > 3 && !all && <button onClick={() => setAll(true)}>{a.seeAll}</button>}
          </div>
          <div className="g">
            {groups.slice(0, all ? 20 : 3).map((x) => (
              <Row
                key={x.id}
                left={<PersonDot name={x.name} />}
                label={x.name}
                sub={`${a.more(x.left)} · ${a.timeLeft(leftWords(Date.parse(x.endsAt) - now))}`}
                value={x.mine ? a.joined : a.join}
                onClick={() =>
                  nav.go(
                    x.mine
                      ? { name: "group", id: x.id }
                      : { name: "groupJoin", code, id, group: x.id, variantId: variant.id },
                  )
                }
              />
            ))}
          </div>
        </>
      )}
    </>
  );
}

/** Starting a group, or joining one: which version, and where it goes. Nothing is ordered yet. */
export function GroupJoinView({
  code,
  id,
  group,
  variantId,
  me,
  setMe,
  nav,
}: {
  code: string;
  id: string;
  group?: string;
  variantId?: number;
  me: Me;
  setMe: (m: Me) => void;
  nav: Nav;
}) {
  const a = ta();
  const w = t();
  const item = useLoad(() => api<Product>(`/shops/${code}/products/${id}`), [code, id]);
  const offer = useLoad(
    () =>
      group
        ? api<GroupFull>(`/groups/${group}`).then((g) => ({
            off: g.offSantim,
            people: g.people,
            endsAt: g.endsAt as string | null,
            open: g.canJoin,
          }))
        : api<ItemExtras>(`/shops/${code}/products/${id}/together`).then((x) => ({
            off: x.together?.offer?.offSantim ?? 0,
            people: x.together?.offer?.people ?? 0,
            endsAt: null as string | null,
            open: Boolean(x.together?.offer),
          })),
    [code, id, group],
  );
  const [picked, setPicked] = useState<number | null>(variantId ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // As the server counts it: off the normal price, and cheaper than buying alone today.
  const inGroup = (v: Product["variants"][number]) =>
    (v.normalSantim ?? v.priceSantim) - (offer.data?.off ?? 0);
  const can =
    item.data?.variants.filter((v) => v.inStock && inGroup(v) >= 1_00 && inGroup(v) < v.priceSantim) ?? [];
  const v = can.find((x) => x.id === picked) ?? can[0];
  const unit = v && offer.data ? inGroup(v) : 0;
  const where = useWhere(code, me, setMe, unit);
  const failed = item.error ?? offer.error ?? where.error;
  if (!item.data || !offer.data || !where.page)
    return failed ? (
      <Failed
        text={failed}
        retry={() => {
          item.reload();
          offer.reload();
          where.reload();
        }}
      />
    ) : (
      <Loading />
    );
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      // So the bot can say when the group is full.
      if (!me.canMessage && (await askToMessage())) setMe({ ...me, canMessage: true });
      const r = await api<GroupFull>(
        group ? `/groups/${group}/join` : `/shops/${code}/products/${id}/groups`,
        { body: { ...where.place, variantId: v!.id, unitSantim: unit } },
      );
      hapticNotify("success");
      nav.replace({ name: "group", id: r.id });
    } catch (err) {
      hapticNotify("error");
      // Already in one for this item: show that one.
      const mine = err instanceof ApiError ? err.fields?.groupId : undefined;
      if (typeof mine === "string") return nav.replace({ name: "group", id: mine });
      setError(says(err));
      item.reload();
      offer.reload();
      setBusy(false);
    }
  };
  return (
    <div className="app" style={{ paddingBottom: 130 }}>
      <PageTitle text={group ? a.joinAGroup : a.startTitle} />
      {(error ?? where.phoneError) && <Notice text={(error ?? where.phoneError)!} error />}
      <div className="g">
        <div className="ci">
          <ItemThumb src={item.data.photos[0]} type={where.page.shop.type} />
          <div className="m">
            <div className="n">{item.data.name}</div>
            <div className="v">
              {v ? a.insteadOf(etb(unit), amount(v.priceSantim)) : w.soldOut}
              {" · "}
              {a.nTogether(offer.data.people)}
            </div>
          </div>
        </div>
      </div>
      {can.length > 1 && (
        <Choices
          options={can.map((x) => ({ id: String(x.id), label: x.options.join(" · ") }))}
          value={String(v?.id)}
          onPick={(x) => setPicked(Number(x))}
        />
      )}
      <WherePart where={where} />
      <p className="foot">
        {a.nothingYet}
        {where.fee > 0 && ` ${a.feeLater(etb(where.fee))}`}
        {offer.data.endsAt && ` ${a.groupEnds(soonAt(offer.data.endsAt))}.`}
      </p>
      <div className="bar">
        <button
          className="pill blue"
          disabled={!v || !offer.data.open || !where.ready || busy}
          onClick={() => void go()}
        >
          {busy ? w.loading : group ? a.joinFor(etb(unit)) : a.startGroup(amount(unit))}
        </button>
      </div>
    </div>
  );
}

/** Picture 2c: one group. */
export function GroupView({ id, nav }: { id: string; nav: Nav }) {
  const a = ta();
  const page = useLoad(async () => {
    const d = await api<GroupFull>(`/groups/${id}`);
    return { ...d, gap: clockGap(d.now) };
  }, [id]);
  const now = useNow(30_000) + (page.data?.gap ?? 0);
  useRefresh(page.reload, 10_000);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const d = page.data;
  if (!d)
    return (
      <div className="app plain">
        <Loading />
      </div>
    );
  const open = d.status === "open" && Date.parse(d.endsAt) > now;
  const missing = Math.max(0, d.people - d.names.length);
  const version = d.versions.find((v) => v.id === d.mine?.variantId) ?? d.versions[0];
  const unit = d.mine?.unitSantim ?? version?.unitSantim ?? 0;
  const normal = d.mine?.normalSantim ?? version?.normalSantim ?? 0;
  const invite = () =>
    void shareCard({ kind: "group", id: d.id }, d.link, a.inviteSay(d.item.name, etb(unit)));
  const leave = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/groups/${id}/leave`, { body: {} });
      hapticNotify("success");
      nav.back();
    } catch (err) {
      hapticNotify("error");
      setError(says(err));
      setAsking(false);
      page.reload();
    } finally {
      setBusy(false);
    }
  };
  const mine = d.mine && d.mine.status !== "out" ? d.mine : null;
  const over =
    mine?.status === "ordered"
      ? a.groupFullNote
      : mine?.status === "ordering"
        ? a.ordering
        : mine?.status === "failed" && d.status === "full"
          ? a.placeFailed
          : d.status === "full"
            ? a.groupFullOther
            : d.status === "stopped"
              ? a.groupStopped
              : a.groupFailed;
  return (
    <div className="app plain" style={{ paddingBottom: 130 }}>
      <PageTitle text={a.together} />
      <div className="g">
        <button
          className="ci"
          onClick={() => nav.go({ name: "product", code: d.shop.code, id: d.item.publicId })}
        >
          <ItemThumb src={d.item.photoUrl} type={d.shop.type} />
          <div className="m">
            <div className="n">{d.item.name}</div>
            <div className="v">
              {a.insteadOf(etb(unit), amount(normal))} · {d.shop.name}
            </div>
          </div>
          <Chev />
        </button>
      </div>
      {error && <Notice text={error} error />}
      <div className="au-ppl">
        {d.names.map((n, i) => (
          <i key={i} style={{ background: n === null ? "var(--a)" : personColour(n) }}>
            {n === null ? a.you : initials(n)}
          </i>
        ))}
        {open && Array.from({ length: missing }, (_, i) => <i key={`o${i}`} className="o" />)}
      </div>
      <div className="au-big">
        <b>{open ? a.more(missing) : d.status === "full" ? a.groupFull : a.ended}</b>
        <span>{open ? a.groupEnds(soonAt(d.endsAt, now)) : over}</span>
      </div>
      {open && (
        <div className="g">
          {mine && (
            <Row
              icon="check"
              colour="#34c759"
              label={a.youJoined}
              sub={mine.fulfilment === "pickup" ? a.pickup : a.deliveryTo(mine.zoneName ?? "")}
            />
          )}
          <Row icon="people" colour="#2a78c0" label={a.whenFull(d.people)} sub={a.whenFullNote} />
          <Row icon="clock" colour="#8e8e93" label={a.ifNotFull} sub={a.ifNotFullNote} />
        </div>
      )}
      {open && mine?.status === "in" && (
        <p className="lead" style={{ textAlign: "center" }}>
          <button className="linkb grey" onClick={() => setAsking(true)}>
            {a.leave}
          </button>
        </p>
      )}
      <div className="bar">
        {mine?.orderId ? (
          <button
            className="pill blue"
            onClick={() => nav.go({ name: "order", code: d.shop.code, id: mine.orderId! })}
          >
            {a.seeOrder}
          </button>
        ) : open && mine ? (
          <button
            className="pill blue"
            onClick={() => {
              haptic("medium");
              invite();
            }}
          >
            {a.invite}
          </button>
        ) : d.canJoin ? (
          <button
            className="pill blue"
            onClick={() => nav.go({ name: "groupJoin", code: d.shop.code, id: d.item.publicId, group: d.id })}
          >
            {a.joinFor(etb(unit))}
          </button>
        ) : (
          <button
            className="pill grey"
            onClick={() => nav.go({ name: "product", code: d.shop.code, id: d.item.publicId })}
          >
            {a.seeItem}
          </button>
        )}
      </div>
      {asking && (
        <Ask
          text={a.leaveAsk}
          yes={a.leave}
          no={a.stay}
          busy={busy}
          onYes={() => void leave()}
          onNo={() => setAsking(false)}
        />
      )}
    </div>
  );
}

/** On the buyer's orders page: groups that aren't orders yet. Nothing when there are none. */
export function MyGroups({ nav }: { nav: Nav }) {
  const a = ta();
  const now = useNow();
  const list = useLoad(() => api<{ groups: MyGroup[] }>("/groups/mine").catch(() => null), []);
  if (!list.data?.groups.length) return null;
  return (
    <>
      <div className="gl">{a.myGroups}</div>
      <div className="g">
        {list.data.groups.map((g) => (
          <button className="ci" key={g.id} onClick={() => nav.go({ name: "group", id: g.id })}>
            <ItemThumb src={g.photoUrl} />
            <div className="m">
              <div className="n">{g.name}</div>
              <div className="v">
                {g.status === "ordering"
                  ? a.ordering
                  : `${etb(g.unitSantim)} · ${a.more(g.left)} · ${a.timeLeft(leftWords(Date.parse(g.endsAt) - now))}`}
              </div>
            </div>
            <Chev />
          </button>
        ))}
      </div>
    </>
  );
}

/** The shop's items with a price together, the groups running now, and what it brought this month. */
export function ShopGroupsView({
  code,
  nav,
  role,
}: {
  code: string;
  nav: Nav;
  role: "owner" | "manager" | "staff";
}) {
  const a = ta();
  const now = useNow();
  const page = useLoad(() => api<ShopGroups>(`/manage/${code}/groups`), [code]);
  const [stop, setStop] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useRefresh(page.reload, 30_000);
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const d = page.data;
  if (!d) return <Loading />;
  const editor = role !== "staff";
  const end = async () => {
    setBusy(true);
    setError(null);
    try {
      page.setData(
        await api<ShopGroups>(`/manage/${code}/groups/${stop}/stop`, { body: { reason: a.stopGroup } }),
      );
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      setError(says(err));
    } finally {
      setBusy(false);
      setStop(null);
    }
  };
  return (
    <div className="app own">
      <PageTitle text={a.together} />
      {!d.on && <Notice text={a.offGroup} />}
      {error && <Notice text={error} error />}
      {!d.allowed ? (
        <PlanLocked
          title={a.offerFirst}
          text={a.offerFirstNote}
          plan={a.planGroup}
          code={code}
          nav={nav}
          owner={role === "owner"}
        />
      ) : (
        d.offers.length === 0 && (
          <div className="au-win">
            <b>{a.offerFirst}</b>
            <span>{a.offerFirstNote}</span>
          </div>
        )
      )}
      {d.offers.length > 0 && (
        <>
          <div className="gl">{a.thisMonth}</div>
          <div className="stats">
            <div>
              <b>{d.month.full}</b>
              <small>{a.fullGroups}</small>
            </div>
            <div>
              <b>{d.month.sold}</b>
              <small>{a.sold}</small>
            </div>
            <div>
              <b>{d.month.newBuyers}</b>
              <small>{a.newBuyers}</small>
            </div>
          </div>
          <div className="g">
            {d.offers.map((o) => (
              <button
                className="ci"
                key={o.productId}
                disabled={!editor}
                onClick={() => nav.go({ name: "manageGroup", code, id: o.productId })}
              >
                <ItemThumb src={o.photoUrl} />
                <div className="m">
                  <div className="n">{o.name}</div>
                  <div className="v">
                    {a.insteadOf(etb(o.lowestSantim - o.offSantim), amount(o.lowestSantim))} ·{" "}
                    {a.nTogether(o.people)}
                  </div>
                </div>
                <span className={`au-tag ${o.active ? "ok" : "gr"}`}>{o.active ? a.on : a.offWord}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {d.groups.length > 0 && (
        <>
          <div className="gl">{a.groupsNow}</div>
          <div className="g">
            {d.groups.map((g) => (
              <div className="it tall" key={g.id}>
                <span>
                  {g.name}
                  <small className="sub">
                    {a.ofPeople(g.joined, g.people)} · {a.timeLeft(leftWords(Date.parse(g.endsAt) - now))}
                  </small>
                </span>
                {editor && (
                  <button className="lnk" onClick={() => setStop(g.id)}>
                    {a.stopShort}
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}
      {stop && (
        <Ask
          text={a.stopGroup}
          yes={a.stopShort}
          no={a.notNow}
          busy={busy}
          onYes={() => void end()}
          onNo={() => setStop(null)}
        />
      )}
      {d.allowed && d.on && editor && (
        <Fab label={a.addItem} onClick={() => nav.go({ name: "manageGroup", code })} />
      )}
    </div>
  );
}

/** Picture 2d: one item's price together. Without an item, it is chosen first. */
export function GroupOfferView({ code, id, nav }: { code: string; id?: string; nav: Nav }) {
  const a = ta();
  const stock = useLoad(() => api<StockData>(`/manage/${code}/stock`), [code]);
  const page = useLoad(() => api<ShopGroups>(`/manage/${code}/groups`), [code]);
  const [picked, setPicked] = useState<string | null>(id ?? null);
  const failed = stock.error ?? page.error;
  if (!stock.data || !page.data)
    return failed ? (
      <Failed
        text={failed}
        retry={() => {
          stock.reload();
          page.reload();
        }}
      />
    ) : (
      <Loading />
    );
  // One row for an item, however many versions it has: the cheapest one's price.
  const items = new Map<string, StockData["items"][number]>();
  for (const i of stock.data.items)
    if (i.shown && !i.hiddenByYeneStore) {
      const had = items.get(i.publicId);
      if (!had || i.priceSantim < had.priceSantim) items.set(i.publicId, { ...i, options: [] });
    }
  const taken = new Set(page.data.offers.map((o) => o.productId));
  const offer = page.data.offers.find((o) => o.productId === picked);
  const item = picked ? items.get(picked) : undefined;
  if (!picked || (!item && !offer))
    return (
      <div className="app own">
        <PageTitle text={a.chooseItem} />
        <PickItem
          items={[...items.values()].filter((i) => !taken.has(i.publicId))}
          onPick={(i) => setPicked(i.publicId)}
          line={(i) => etb(i.priceSantim)}
        />
      </div>
    );
  const costs = stock.data.items
    .filter((i) => i.publicId === picked && i.costSantim != null)
    .map((i) => i.priceSantim - i.costSantim!);
  return (
    <OfferForm
      key={picked}
      code={code}
      nav={nav}
      offer={offer}
      productId={picked}
      name={item?.name ?? offer!.name}
      photo={item?.photo ?? offer!.photoUrl}
      usual={item?.priceSantim ?? offer!.lowestSantim}
      profit={costs.length ? Math.min(...costs) : null}
      versions={stock.data.items.filter((i) => i.publicId === picked).length > 1}
    />
  );
}

function OfferForm({
  code,
  nav,
  offer,
  productId,
  name,
  photo,
  usual,
  profit,
  versions,
}: {
  code: string;
  nav: Nav;
  offer?: GroupOffer;
  productId: string;
  name: string;
  photo: string | null;
  usual: number;
  /** What the owner keeps on one at the usual price (the least of the versions), or null. */
  profit: number | null;
  versions: boolean;
}) {
  const a = ta();
  const w = t();
  const [price, setPrice] = useState(offer ? fromSantim(usual - offer.offSantim) : "");
  const [people, setPeople] = useState(String(offer?.people ?? 5));
  const [hours, setHours] = useState(offer?.hours ?? 24);
  const [near, setNear] = useState(offer?.near ?? false);
  const [active, setActive] = useState(offer?.active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const together = toSantim(price);
  const off = together !== null ? usual - together : 0;
  const n = Number(people);
  const ready = together !== null && off > 0 && Number.isInteger(n) && n >= 2 && n <= 20;
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/manage/${code}/products/${productId}/together`, {
        method: "PUT",
        body: { offSantim: off, people: n, hours, near, active },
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
    <div className="app own" style={{ paddingBottom: 130 }}>
      <PageTitle text={a.together} />
      {error && <Notice text={error} error />}
      <div className="g">
        <div className="ci">
          <ItemThumb src={photo} />
          <div className="m">
            <div className="n">{name}</div>
            <div className="v">{a.usual(etb(usual))}</div>
          </div>
          <Switch on={active} label={a.offerOn} onChange={setActive} />
        </div>
      </div>
      <div className="g nt">
        <label className="it">
          <span>{a.priceTogether}</span>
          <input
            className="au-in"
            inputMode="numeric"
            value={price}
            placeholder={amount(Math.round((usual * 0.8) / 1000) * 1000)}
            maxLength={12}
            onChange={(e) => setPrice(e.target.value.replace(/[^\d,.]/g, ""))}
          />
        </label>
        <label className="it">
          <span>{a.peopleNeeded}</span>
          <input
            className="au-in"
            inputMode="numeric"
            value={people}
            maxLength={2}
            onChange={(e) => setPeople(e.target.value.replace(/\D/g, ""))}
          />
        </label>
        <label className="it">
          <span>{a.timeToFill}</span>
          <select
            className="inl set"
            style={{ flex: "none", textAlign: "right", direction: "ltr" }}
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
          >
            {[...new Set([6, 12, 24, 48, 72, hours])]
              .sort((x, y) => x - y)
              .map((h) => (
                <option key={h} value={h}>
                  {a.hours(h)}
                </option>
              ))}
          </select>
        </label>
      </div>
      {ready && profit !== null && (
        <p className={`foot${profit - off < 0 ? " bad" : ""}`}>
          {profit - off >= 0 ? a.keepEach(etb(profit - off)) : a.loseEach(etb(off - profit))}
        </p>
      )}
      {versions && <p className="foot">{a.versionsNote}</p>}
      <div className="g">
        <div className="it tall">
          <span>
            {a.near}
            <small className="sub">{a.nearNote}</small>
          </span>
          <Switch on={near} label={a.near} onChange={setNear} />
        </div>
      </div>
      <div className="bar">
        <button className="pill blue" disabled={!ready || busy} onClick={() => void save()}>
          {busy ? w.loading : a.save}
        </button>
      </div>
    </div>
  );
}

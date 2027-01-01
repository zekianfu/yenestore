import { useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { localPhone } from "../lib/admin";
import { api } from "../lib/api";
import { tp } from "../lib/i18n-page";
import { useDebounced, useLoad, when } from "../lib/load";
import { amount } from "../lib/money";
import { dayOnly } from "../lib/owner";
import { useRemembered } from "../lib/remember";
import { Failed, Loading, PageTitle } from "./common";
import { Face } from "./Face";
import { BigNumber, Row, Seg } from "./MoneyParts";
import type { CodesPage } from "../lib/discounts";
import { codeSays } from "../lib/discounts";

interface Customer {
  ref: string;
  name: string;
  phone: string | null;
  times: number;
  santim: number;
  lastAt: string;
}
interface CustomerPage {
  customers: Customer[];
  total: number;
  more: boolean;
}
type Filter = "all" | "regular" | "quiet";

/** An instant as a day in Addis, "21 Dec". */
const day = (iso: string) => dayOnly(new Date(Date.parse(iso) + 3 * 3600_000).toISOString().slice(0, 10));
/** One colour for one person, the same every time. */
const colourOf = (ref: string) => Number(ref.slice(1)) || 0;

export function CustomersView({ code, nav }: { code: string; nav: Nav }) {
  const p = tp();
  const [filter, setFilter] = useRemembered<Filter>(`customers:${code}:filter`, "all");
  const [q, setQ] = useRemembered(`customers:${code}:q`, "");
  const typed = useDebounced(q.trim());
  const [pages, setPages] = useState(1);
  const key = `${filter}|${typed}`;
  const [shownKey, setShownKey] = useState(key);
  // Another filter or search starts from its first page again.
  if (shownKey !== key) {
    setShownKey(key);
    setPages(1);
  }
  const list = useLoad(async () => {
    const one = (page: number) => {
      const params = new URLSearchParams({ filter, page: String(page) });
      if (typed) params.set("q", typed);
      return api<CustomerPage>(`/manage/${code}/customers?${params}`);
    };
    const all = await Promise.all(Array.from({ length: pages }, (_, i) => one(i + 1)));
    return { ...all.at(-1)!, customers: all.flatMap((x) => x.customers), total: all[0]!.total };
  }, [code, filter, typed, pages]);
  const codes = useLoad(() => api<CodesPage>(`/manage/${code}/discounts`), [code]);
  const on = codes.data?.codes.filter((c) => c.on) ?? [];
  const d = list.data;
  return (
    <div className="app own" style={{ paddingBottom: 40 }}>
      <PageTitle text={p.customers} />
      <label className="search">
        <Icon name="search" size={18} />
        <input
          value={q}
          placeholder={p.nameOrPhone}
          enterKeyHint="search"
          maxLength={60}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      <Seg
        value={filter}
        onPick={setFilter}
        options={[
          { id: "all", label: p.all },
          { id: "regular", label: p.regulars },
          { id: "quiet", label: p.quiet },
        ]}
      />
      {list.error && !d ? (
        <Failed text={list.error} retry={list.reload} />
      ) : !d ? (
        <Loading />
      ) : d.total === 0 ? (
        <p className="empty">{typed || filter !== "all" ? p.noneFound : p.noCustomers}</p>
      ) : (
        <>
          <div className="gl">{p.nCustomers(d.total)}</div>
          <div className="g">
            {d.customers.map((c) => (
              <Row
                key={c.ref}
                left={<Face p={{ id: colourOf(c.ref), name: c.name }} />}
                label={c.name}
                sub={p.bought(c.times, day(c.lastAt))}
                value={amount(c.santim)}
                onClick={() => nav.go({ name: "manageCustomer", code, id: c.ref })}
              />
            ))}
            {d.more && (
              <button className="it" onClick={() => setPages((n) => n + 1)}>
                <span className="a-ink">{p.showMore}</span>
              </button>
            )}
          </div>
        </>
      )}
      <p className="foot">
        {filter === "regular" ? p.regularsNote : filter === "quiet" ? p.quietNote : p.customersNote}
      </p>
      <div className="g">
        <Row
          icon="tag"
          colour="#ff9500"
          label={p.discountCodes}
          sub={on[0] ? codeSays(on[0]) : p.codesNone}
          value={on.length ? p.codesOn(on.length) : undefined}
          onClick={() => nav.go({ name: "manageCodes", code })}
        />
      </div>
    </div>
  );
}

export function CustomerView({ code, id, nav }: { code: string; id: string; nav: Nav }) {
  const p = tp();
  const page = useLoad(
    () =>
      api<
        Customer & {
          firstAt: string;
          credit: { personId: number; owesSantim: number } | null;
          bought: Array<{ what: "order" | "sale"; number: number; at: string; santim: number }>;
        }
      >(`/manage/${code}/customers/${id}`),
    [code, id],
  );
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  const c = page.data;
  if (!c) return <Loading />;
  return (
    <div className="app own" style={{ paddingBottom: 40 }}>
      <PageTitle text={c.name} />
      <BigNumber
        label={p.spent}
        santim={c.santim}
        sub={`${p.bought(c.times, day(c.lastAt))} · ${p.since(day(c.firstAt))}`}
      />
      {(c.phone || c.credit) && (
        <div className="g">
          {c.phone && (
            <a className="it" href={`tel:${c.phone}`}>
              <div className="tile" style={{ background: "#34c759" }}>
                <Icon name="phone" size={18} />
              </div>
              <span>{p.call}</span>
              <em>{localPhone(c.phone)}</em>
            </a>
          )}
          {c.credit && (
            <Row
              icon="book"
              colour="#5856d6"
              label={c.credit.owesSantim > 0 ? p.owesYou : p.inCreditBook}
              value={c.credit.owesSantim > 0 ? amount(c.credit.owesSantim) : undefined}
              onClick={() => nav.go({ name: "manageCreditPerson", code, id: c.credit!.personId })}
            />
          )}
        </div>
      )}
      <div className="gl">{p.boughtList}</div>
      <div className="g">
        {c.bought.map((b) => (
          <Row
            key={`${b.what}${b.number}`}
            label={b.what === "order" ? p.orderNo(b.number) : p.saleInShop}
            sub={when(b.at)}
            value={amount(b.santim)}
            onClick={
              b.what === "order" ? () => nav.go({ name: "manageOrder", code, number: b.number }) : undefined
            }
          />
        ))}
      </div>
    </div>
  );
}

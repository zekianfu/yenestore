import { useState } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { api } from "../lib/api";
import { t } from "../lib/i18n";
import { tca } from "../lib/i18n-catalogue";
import { useLoad } from "../lib/load";
import { haptic, hapticNotify } from "../lib/telegram";
import { Chev, Fab, Failed, Loading, Notice, PageTitle } from "./common";

/** The shop's own categories (2 Jan 2027): new, another name, or gone. */
interface Category {
  id: number;
  name: string;
  items: number;
}
const says = (e: unknown) => (e instanceof Error ? e.message : t().errSomething);

export function ShopCategoriesView({ code }: { code: string }) {
  const w = tca();
  const page = useLoad(() => api<{ categories: Category[] }>(`/manage/${code}/categories`), [code]);
  const [open, setOpen] = useState<Category | "new" | null>(null);
  const list = page.data?.categories;
  if (page.error && !list) return <Failed text={page.error} retry={page.reload} />;
  if (!list) return <Loading />;
  return (
    <div className="app own" style={{ paddingBottom: 120 }}>
      <PageTitle text={w.categories} />
      {list.length === 0 ? (
        <p className="empty">{w.empty}</p>
      ) : (
        <div className="g">
          {list.map((c) => (
            <button key={c.id} className="it tall" onClick={() => setOpen(c)}>
              <span>
                {c.name}
                <small className="sub">{w.items(c.items)}</small>
              </span>
              <Chev />
            </button>
          ))}
        </div>
      )}
      <Fab label={w.add} onClick={() => setOpen("new")} />
      {open && (
        <CategorySheet
          key={open === "new" ? "new" : open.id}
          code={code}
          c={open === "new" ? null : open}
          others={list.filter((x) => open === "new" || x.id !== open.id)}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null);
            page.reload();
          }}
        />
      )}
    </div>
  );
}

function CategorySheet({
  code,
  c,
  others,
  onClose,
  onDone,
}: {
  code: string;
  c: Category | null;
  others: Category[];
  onClose: () => void;
  onDone: () => void;
}) {
  const w = tca();
  const [name, setName] = useState(c?.name ?? "");
  const [removing, setRemoving] = useState(false);
  const [to, setTo] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (path: string, method: "POST" | "PUT", body: unknown) => {
    setBusy(true);
    setError(null);
    try {
      await api(`/manage/${code}/categories${path}`, { method, body });
      hapticNotify("success");
      onDone();
    } catch (e) {
      hapticNotify("error");
      setError(says(e));
      setBusy(false);
    }
  };
  const title = !c ? w.add : removing ? w.removeAsk(c.name) : c.name;
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        {error && <Notice text={error} error />}
        {c && removing ? (
          <>
            {c.items > 0 && (
              <div className="g">
                <label className="it">
                  <span>{w.move(c.items)}</span>
                  <select
                    className="set"
                    value={to ?? ""}
                    onChange={(e) => setTo(e.target.value ? Number(e.target.value) : null)}
                  >
                    <option value="">{w.noCategory}</option>
                    {others.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                  <Chev />
                </label>
              </div>
            )}
            {c.items > 0 && <p className="foot">{w.stays}</p>}
            <div className="leave-acts">
              <button
                className="pill grey red-text"
                disabled={busy}
                onClick={() => void send(`/${c.id}/remove`, "POST", { moveTo: to })}
              >
                {w.yes}
              </button>
              <button className="pill blue" disabled={busy} onClick={() => setRemoving(false)}>
                {w.keep}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="g">
              <label className="it">
                <span className="po-k">{w.name}</span>
                <input value={name} maxLength={60} autoFocus={!c} onChange={(e) => setName(e.target.value)} />
              </label>
            </div>
            {c && (
              <div className="g">
                <button
                  className="it"
                  disabled={busy}
                  onClick={() => {
                    haptic("light");
                    setRemoving(true);
                  }}
                >
                  <div className="tile" style={{ background: "#ff3b30" }}>
                    <Icon name="trash" size={18} />
                  </div>
                  <span className="red-text">{w.remove}</span>
                </button>
              </div>
            )}
            <div style={{ padding: "0 16px" }}>
              <button
                className="pill blue"
                disabled={busy || name.trim().length < 2 || name.trim() === c?.name}
                onClick={() => void send(c ? `/${c.id}` : "", c ? "PUT" : "POST", { name })}
              >
                {busy ? t().loading : w.save}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** On a product: makes a hidden copy and opens it. */
export function CopyProduct({
  code,
  id,
  changed,
  hidden,
  nav,
  onError,
}: {
  code: string;
  id: string;
  /** Taken off by Yene Store: a copy would bring it back. */
  hidden: boolean;
  /** Something on the page isn't saved yet: the copy would be without it. */
  changed: boolean;
  nav: Nav;
  onError: (text: string) => void;
}) {
  const w = tca();
  const [busy, setBusy] = useState(false);
  const copy = async () => {
    setBusy(true);
    haptic("medium");
    try {
      const made = await api<{ publicId: string; missing: number }>(`/manage/${code}/products/${id}/copy`, {
        method: "POST",
        // Up to eight photos are copied.
        timeoutMs: 60_000,
      });
      hapticNotify("success");
      nav.go({ name: "manageProduct", code, id: made.publicId, copied: made.missing });
    } catch (e) {
      hapticNotify("error");
      onError(says(e));
    } finally {
      setBusy(false);
    }
  };
  if (hidden) return null;
  return (
    <div className="g">
      <button className="it tall" disabled={busy || changed} onClick={() => void copy()}>
        <div className="tile" style={{ background: "#5856d6" }}>
          <Icon name="doc" size={18} />
        </div>
        <span>
          {busy ? w.copying : w.copy}
          <small className="sub">{changed ? w.copySave : w.copySub}</small>
        </span>
      </button>
    </div>
  );
}

export function CopiedNotice({ missing }: { missing: number }) {
  const w = tca();
  return <Notice text={missing ? `${w.copied} ${w.missing(missing)}` : w.copied} />;
}

import { useEffect, useState, type ReactNode } from "react";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { api, type Me } from "../lib/api";
import type { Both } from "../lib/find";
import { language, t } from "../lib/i18n";
import { tw } from "../lib/i18n-find-team";
import { useLoad } from "../lib/load";
import { haptic, hapticNotify } from "../lib/telegram";
import { Chev, Failed, Loading, Notice, PageTitle, Toast } from "./common";
import { Ask, Seg } from "./MoneyParts";

/**
 * Search, for shop owners and Yene Store staff (sheet 5 of design-renders-2027-01-01-search): what
 * people search for, what makes one item easy to find, the searches that found nothing, and the
 * words that mean the same. Numbers only: the server never keeps who searched.
 */

const words = (e: unknown) => (e instanceof Error ? e.message : t().errSomething);
const say = (b: Both | null) => (b ? b[language() === "am" ? "am" : "en"] : "");

// ── What people search for ───────────────────────────────────

type OwnerSearches =
  | { allowed: false }
  | {
      allowed: true;
      searches: number;
      shown: number;
      wanted: { words: string; searches: number; items: number }[];
      found: { words: string; opened: number }[];
    };

export function OwnerSearchesView({ code, me, nav }: { code: string; me: Me; nav: Nav }) {
  const w = tw();
  const page = useLoad(() => api<OwnerSearches>(`/manage/${code}/searches`), [code]);
  const d = page.data;
  if (page.error && !d) return <Failed text={page.error} retry={page.reload} />;
  if (!d) return <Loading />;
  if (!d.allowed)
    return (
      <div className="app own">
        <PageTitle text={w.title} />
        <Notice text={`${w.planTitle} ${w.planSay}`} />
        {me.shops.find((s) => s.code === code)?.role === "owner" && (
          <div className="g">
            <button className="it" onClick={() => nav.go({ name: "manageBilling", code })}>
              <span className="a-ink">{w.seePlans}</span>
              <Chev />
            </button>
          </div>
        )}
      </div>
    );
  const most = Math.max(1, ...d.found.map((f) => f.opened));
  return (
    <div className="app own">
      <PageTitle text={w.title} />
      <div className="stats two">
        <div>
          <b>{d.searches.toLocaleString("en-US")}</b>
          <small>{w.searchesWeek}</small>
        </div>
        <div>
          <b>{d.shown.toLocaleString("en-US")}</b>
          <small>{w.foundYou}</small>
        </div>
      </div>
      {d.wanted.length > 0 && (
        <>
          <div className="gl">{w.wanted}</div>
          <div className="g nt">
            {d.wanted.map((x) => (
              <div key={x.words} className="it tall">
                <span>
                  {x.words}
                  <small className="sub">{w.wantedRow(x.searches, x.items)}</small>
                </span>
                <button
                  className="minib"
                  aria-label={`${w.add}: ${x.words}`}
                  onClick={() => nav.go({ name: "manageProduct", code, start: x.words })}
                >
                  {w.add}
                </button>
              </div>
            ))}
          </div>
        </>
      )}
      {d.found.length > 0 && (
        <>
          <div className="gl">{w.howFound}</div>
          <div className="g nt">
            {d.found.map((f) => (
              <div key={f.words} className="it hb">
                <span>{f.words}</span>
                <i>
                  <u style={{ width: `${Math.max(3, (f.opened / most) * 100)}%` }} />
                </i>
                <em>{f.opened.toLocaleString("en-US")}</em>
              </div>
            ))}
          </div>
        </>
      )}
      {d.wanted.length + d.found.length === 0 ? (
        <Notice text={`${w.nothingYet}. ${w.nothingYetSay}`} />
      ) : (
        <p className="foot">{w.onlyNumbers}</p>
      )}
    </div>
  );
}

// ── Easy to find (one item) ──────────────────────────────────

interface Easy {
  shown: boolean;
  photo: boolean;
  category: { key: string; label: Both | null; chosen: boolean };
  categories: { key: string; label: Both }[];
  brand: string | null;
  asksBrand: boolean;
  asksColour: boolean;
  nameAm: string | null;
  nameAmIdea: string | null;
  amharic: boolean;
  words: string[];
  auto: string[];
}

function Mark({ ok }: { ok: boolean }) {
  return (
    <div className={`fk${ok ? "" : " no"}`}>
      <Icon name={ok ? "check" : "plus"} size={14} />
    </div>
  );
}

export function EasyToFindView({
  code,
  id,
  title,
  me,
  nav,
}: {
  code: string;
  id: string;
  title: string;
  me: Me;
  nav: Nav;
}) {
  const w = tw();
  const path = `/manage/${code}/products/${id}/find`;
  const page = useLoad(() => api<Easy>(path), [path]);
  const [saved, setSaved] = useState<Easy | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const d = saved ?? page.data;
  if (page.error && !d) return <Failed text={page.error} retry={page.reload} />;
  if (!d) return <Loading />;
  const canEdit = me.shops.find((s) => s.code === code)?.role !== "staff";

  const put = async (change: { category?: string | null; nameAm?: string | null; words?: string[] }) => {
    setBusy(true);
    setError(null);
    try {
      setSaved(await api<Easy>(path, { method: "PUT", body: change }));
      hapticNotify("success");
      setDone(true);
      return true;
    } catch (e) {
      hapticNotify("error");
      setError(words(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const addWord = async () => {
    const word = (adding ?? "").trim();
    if (!word) return setAdding(null);
    if (await put({ words: [...d.words, word] })) setAdding("");
  };
  const typed = name ?? d.nameAm ?? "";
  const back = canEdit ? (
    <button className="lnk" onClick={() => nav.back()}>
      {w.add}
    </button>
  ) : null;

  return (
    <div className="app own">
      <PageTitle text={title} />
      {!d.shown && <Notice text={w.notShown} />}
      {error && <Notice text={error} error />}
      <div className="gl">{w.easy}</div>
      <div className="g nt">
        <div className="it tall">
          <Mark ok={d.photo} />
          <span>
            {w.photo}
            {!d.photo && <small className="sub">{w.noPhoto}</small>}
          </span>
          {!d.photo && back}
        </div>
        <label className="it tall">
          <Mark ok />
          <span>
            {w.category}
            {!d.category.chosen && <small className="sub">{w.guessed}</small>}
          </span>
          <select
            className="set fsel"
            aria-label={w.category}
            value={d.category.key}
            disabled={!canEdit || busy}
            onChange={(e) => void put({ category: e.target.value })}
          >
            {d.categories.map((c) => (
              <option key={c.key} value={c.key}>
                {say(c.label)}
              </option>
            ))}
          </select>
        </label>
        {(d.brand || d.asksBrand) && (
          <div className="it tall">
            <Mark ok={!!d.brand} />
            <span>
              {w.brand}
              {!d.brand && <small className="sub">{w.brandSay}</small>}
            </span>
            {d.brand ? <em>{d.brand}</em> : back}
          </div>
        )}
        {d.asksColour && (
          <div className="it tall">
            <Mark ok={false} />
            <span>
              {w.colour}
              <small className="sub">{w.colourSay}</small>
            </span>
            {back}
          </div>
        )}
        {!d.amharic && (
          <div className="it tall">
            <Mark ok={!!d.nameAm} />
            <span>
              {w.nameAm}
              <input
                className="fam"
                lang="am"
                value={typed}
                maxLength={120}
                disabled={!canEdit || busy}
                aria-label={w.nameAm}
                placeholder={d.nameAmIdea ?? w.nameAmHint}
                onChange={(e) => setName(e.target.value)}
              />
            </span>
            {canEdit && name !== null && name.trim() !== (d.nameAm ?? "") ? (
              <button
                className="lnk"
                disabled={busy}
                onClick={() => void put({ nameAm: name.trim() || null }).then((ok) => ok && setName(null))}
              >
                {w.save}
              </button>
            ) : canEdit && d.nameAmIdea && !typed ? (
              <button className="lnk" disabled={busy} onClick={() => void put({ nameAm: d.nameAmIdea })}>
                {w.useThis}
              </button>
            ) : null}
          </div>
        )}
      </div>

      <div className="gl">{w.wordsTitle}</div>
      <div className="g">
        <div className="wchips fw">
          {d.auto.map((x) => (
            <span key={x}>{x}</span>
          ))}
          {d.words.map((x) =>
            canEdit ? (
              <button
                key={`own ${x}`}
                disabled={busy}
                aria-label={w.removeWord(x)}
                onClick={() => void put({ words: d.words.filter((o) => o !== x) })}
              >
                {x}
                <Icon name="x" size={13} />
              </button>
            ) : (
              <span key={`own ${x}`}>{x}</span>
            ),
          )}
          {canEdit && adding === null && (
            <button className="addw" onClick={() => (haptic("light"), setAdding(""))}>
              + {w.addWord}
            </button>
          )}
        </div>
        {adding !== null && (
          <form
            className="it"
            onSubmit={(e) => {
              e.preventDefault();
              void addWord();
            }}
          >
            <input
              autoFocus
              className="fam"
              value={adding}
              maxLength={40}
              aria-label={w.addWord}
              placeholder={w.addWordHint}
              enterKeyHint="done"
              onChange={(e) => setAdding(e.target.value)}
            />
            <button className="lnk" disabled={busy}>
              {adding.trim() ? w.add : w.cancel}
            </button>
          </form>
        )}
      </div>
      <p className="foot">{w.ownWords}</p>
      {done && <Toast text={w.saved} onDone={() => setDone(false)} />}
    </div>
  );
}

// ── Searches (staff) ─────────────────────────────────────────

interface StaffRow {
  words: string;
  searches: number;
  items: number;
  category: string | null;
  meant: string | null;
  told: boolean;
  hidden: boolean;
}
interface StaffSearches {
  week: { searches: number; foundPct: number | null; waitMs: number | null };
  rows: StaffRow[];
  categories: { key: string; label: Both }[];
}
type Show = "top" | "nothing";
/** Shops hear only about what at least this many people searched for (the server checks it too). */
const ENOUGH = 3;

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div
        className="sheet leave-sheet"
        role="dialog"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function AdminSearchesView({ me, nav }: { me: Me; nav: Nav }) {
  const w = tw();
  const [show, setShow] = useState<Show>("top");
  const page = useLoad(() => api<StaffSearches>(`/admin/searches?show=${show}`), [show]);
  const [open, setOpen] = useState<{ row: StaffRow; act: "same" | "tell" | "more" } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const d = page.data;
  const admin = me.platformRole === "super_admin";
  const done = (text: string) => {
    setOpen(null);
    setToast(text);
    page.reload();
  };
  if (page.error && !d) return <Failed text={page.error} retry={page.reload} />;
  if (!d) return <Loading />;
  const more = (r: StaffRow) =>
    [
      show === "top" ? w.items(r.items) : r.meant ? w.closeTo(r.meant) : w.noShop,
      r.told ? w.told : null,
      r.hidden ? w.hiddenWord : null,
    ]
      .filter(Boolean)
      .join(" · ");
  return (
    <div className="app own">
      <PageTitle text={w.searches} />
      <div className="stats">
        <div>
          <b>{d.week.searches.toLocaleString("en-US")}</b>
          <small>{w.thisWeek}</small>
        </div>
        <div>
          <b>{d.week.foundPct === null ? "–" : `${d.week.foundPct}%`}</b>
          <small>{w.foundItems}</small>
        </div>
        <div>
          <b>{d.week.waitMs === null ? "–" : w.seconds(d.week.waitMs)}</b>
          <small>{w.usualWait}</small>
        </div>
      </div>
      <Seg
        options={[
          { id: "top", label: w.most },
          { id: "nothing", label: w.nothing },
        ]}
        value={show}
        onPick={setShow}
      />
      {page.error && <Notice text={page.error} error />}
      {d.rows.length === 0 ? (
        <Notice text={show === "top" ? w.emptyTop : w.emptyNothing} />
      ) : (
        <div className="g nt">
          {d.rows.map((r) => (
            <div key={r.words} className="it tall ch-row">
              <button
                className="ch-open"
                disabled={!admin}
                onClick={() => (haptic("light"), setOpen({ row: r, act: "more" }))}
              >
                <span>
                  {r.words}
                  <small className="sub">{w.staffRow(r.searches, more(r))}</small>
                </span>
              </button>
              {admin && show === "nothing" && !r.told && !r.hidden && (r.meant || r.searches >= ENOUGH) && (
                <button
                  className="minib"
                  onClick={() => (haptic("light"), setOpen({ row: r, act: r.meant ? "same" : "tell" }))}
                >
                  {r.meant ? w.sameAs : w.tellShops}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="g">
        <button className="it tall" onClick={() => nav.go({ name: "adminSame" })}>
          <div className="tile" style={{ background: "#5856d6" }}>
            <Icon name="chat" size={18} />
          </div>
          <span>
            {w.same}
            <small className="sub">{w.sameSub}</small>
          </span>
          <Chev />
        </button>
      </div>
      <p className="foot">{w.staffFoot}</p>
      {open?.act === "same" && (
        <SameAsSheet row={open.row} onClose={() => setOpen(null)} onDone={() => done(w.saved)} />
      )}
      {open?.act === "tell" && (
        <TellSheet
          row={open.row}
          categories={d.categories}
          onClose={() => setOpen(null)}
          onDone={(c) => done(w.sent(c))}
        />
      )}
      {open?.act === "more" && (
        <MoreSheet
          row={open.row}
          nothing={show === "nothing"}
          onPick={(act) => setOpen({ row: open.row, act })}
          onClose={() => setOpen(null)}
          onDone={() => done(w.saved)}
        />
      )}
      {toast && <Toast text={toast} onDone={() => setToast(null)} />}
    </div>
  );
}

function MoreSheet({
  row,
  nothing,
  onPick,
  onClose,
  onDone,
}: {
  row: StaffRow;
  nothing: boolean;
  onPick: (act: "same" | "tell") => void;
  onClose: () => void;
  onDone: () => void;
}) {
  const w = tw();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hide = async () => {
    setBusy(true);
    try {
      await api("/admin/searches/hidden", { body: { words: row.words, hidden: !row.hidden } });
      onDone();
    } catch (e) {
      setError(words(e));
      setBusy(false);
    }
  };
  return (
    <Sheet title={row.words} onClose={onClose}>
      {error && <Notice text={error} error />}
      <div className="leave-acts">
        <button className="pill grey" onClick={() => onPick("same")}>
          {w.sameAs}…
        </button>
        {nothing && row.searches >= ENOUGH && (
          <button className="pill grey" onClick={() => onPick("tell")}>
            {w.tellShops}
          </button>
        )}
        <button className="pill grey" disabled={busy} onClick={() => void hide()}>
          {row.hidden ? w.show : w.hide}
        </button>
        <button className="pill blue" onClick={onClose}>
          {w.cancel}
        </button>
      </div>
    </Sheet>
  );
}

function SameAsSheet({ row, onClose, onDone }: { row: StaffRow; onClose: () => void; onDone: () => void }) {
  const w = tw();
  const [as, setAs] = useState(row.meant ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api("/admin/searches/same", { body: { words: row.words, as } });
      hapticNotify("success");
      onDone();
    } catch (e) {
      hapticNotify("error");
      setError(words(e));
      setBusy(false);
    }
  };
  return (
    <Sheet title={w.sameAsTitle(row.words)} onClose={onClose}>
      {error && <Notice text={error} error />}
      <div className="g">
        <div className="it">
          <input
            className="fam"
            value={as}
            maxLength={40}
            aria-label={w.sameAsHint}
            placeholder={w.sameAsHint}
            onChange={(e) => setAs(e.target.value)}
          />
        </div>
      </div>
      <p className="foot">{w.sameAsNote}</p>
      <div className="leave-acts">
        <button className="pill blue" disabled={busy || !as.trim()} onClick={() => void save()}>
          {w.save}
        </button>
        <button className="pill grey" disabled={busy} onClick={onClose}>
          {w.cancel}
        </button>
      </div>
    </Sheet>
  );
}

function TellSheet({
  row,
  categories,
  onClose,
  onDone,
}: {
  row: StaffRow;
  categories: StaffSearches["categories"];
  onClose: () => void;
  onDone: (shops: number) => void;
}) {
  const w = tw();
  const [category, setCategory] = useState(row.category ?? "");
  const [shops, setShops] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tell = (to: string, send: boolean) =>
    api<{ shops: number }>("/admin/searches/tell", { body: { words: row.words, category: to, send } });
  // How many shops it would reach, before anything is sent.
  useEffect(() => {
    if (!category) return;
    let here = true;
    tell(category, false).then(
      (r) => here && (setShops(r.shops), setError(null)),
      (e: unknown) => here && setError(words(e)),
    );
    return () => {
      here = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category]);
  const send = async () => {
    setBusy(true);
    try {
      const r = await tell(category, true);
      hapticNotify("success");
      onDone(r.shops);
    } catch (e) {
      hapticNotify("error");
      setError(words(e));
      setBusy(false);
    }
  };
  return (
    <Sheet title={w.tellTitle(row.words)} onClose={onClose}>
      {error && <Notice text={error} error />}
      <div className="g">
        <label className="it">
          <span>{w.tellWhich}</span>
          <select
            className="set fsel"
            aria-label={w.tellWhich}
            value={category}
            onChange={(e) => (setShops(null), setCategory(e.target.value))}
          >
            {!category && <option value="">{w.choose}</option>}
            {categories.map((c) => (
              <option key={c.key} value={c.key}>
                {say(c.label)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {shops !== null && <p className="foot">{w.tellCount(shops)}</p>}
      <div className="leave-acts">
        <button className="pill blue" disabled={busy || !shops} onClick={() => void send()}>
          {w.send}
        </button>
        <button className="pill grey" disabled={busy} onClick={onClose}>
          {w.cancel}
        </button>
      </div>
    </Sheet>
  );
}

// ── Words that mean the same (staff) ─────────────────────────

interface SameGroup {
  id: number;
  words: string[];
}

export function AdminSameView({ me }: { me: Me }) {
  const w = tw();
  const page = useLoad(() => api<{ groups: SameGroup[] }>("/admin/same"), []);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<SameGroup | "new" | null>(null);
  const admin = me.platformRole === "super_admin";
  if (page.error && !page.data) return <Failed text={page.error} retry={page.reload} />;
  if (!page.data) return <Loading />;
  const key = q.trim().toLowerCase();
  const groups = page.data.groups.filter((g) => !key || g.words.some((x) => x.toLowerCase().includes(key)));
  return (
    <div className="app own">
      <PageTitle text={w.same} />
      <div className="g">
        <div className="it">
          <Icon name="search" size={18} />
          <input
            className="fam"
            type="search"
            value={q}
            aria-label={w.findWord}
            placeholder={w.findWord}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>
      {admin && (
        <div className="g">
          <button className="it" onClick={() => setOpen("new")}>
            <div className="tile" style={{ background: "#2a78c0" }}>
              <Icon name="plus" size={18} />
            </div>
            <span>{w.addGroup}</span>
            <Chev />
          </button>
        </div>
      )}
      <div className="gl">{w.groups(groups.length)}</div>
      {groups.length === 0 ? (
        <Notice text={w.noGroups} />
      ) : (
        <div className="g nt">
          {groups.map((g) => (
            <button key={g.id} className="it tall samew" disabled={!admin} onClick={() => setOpen(g)}>
              <span>
                <b>{g.words[0]}</b>
                <small className="sub">{g.words.slice(1).join(" · ")}</small>
              </span>
              {admin && <Chev />}
            </button>
          ))}
        </div>
      )}
      {open && (
        <GroupSheet
          group={open === "new" ? null : open}
          start={open === "new" ? q.trim() : ""}
          onClose={() => setOpen(null)}
          onDone={() => (setOpen(null), page.reload())}
        />
      )}
    </div>
  );
}

function GroupSheet({
  group,
  start,
  onClose,
  onDone,
}: {
  group: SameGroup | null;
  start: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const w = tw();
  const [text, setText] = useState(group ? group.words.join("\n") : start && `${start}\n`);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      hapticNotify("success");
      onDone();
    } catch (e) {
      hapticNotify("error");
      setAsking(false);
      setError(words(e));
      setBusy(false);
    }
  };
  if (asking && group)
    return (
      <Ask
        text={w.deleteAsk}
        yes={w.deleteYes}
        no={w.keep}
        busy={busy}
        onYes={() => void run(() => api(`/admin/same/${group.id}`, { method: "DELETE" }))}
        onNo={() => setAsking(false)}
      />
    );
  const list = text
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);
  return (
    <Sheet title={group ? w.editGroup : w.addGroup} onClose={onClose}>
      {error && <Notice text={error} error />}
      <div className="g">
        <div className="it">
          <textarea
            className="fam"
            rows={8}
            value={text}
            aria-label={w.sameHint}
            placeholder={w.sameHint}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
      </div>
      <p className="foot">{w.sameNote}</p>
      <div className="leave-acts">
        <button
          className="pill blue"
          disabled={busy || list.length < 2}
          onClick={() =>
            void run(() =>
              api(group ? `/admin/same/${group.id}` : "/admin/same", {
                method: group ? "PUT" : "POST",
                body: { words: list },
              }),
            )
          }
        >
          {w.save}
        </button>
        {group && (
          <button className="pill grey red-text" disabled={busy} onClick={() => setAsking(true)}>
            {w.deleteGroup}
          </button>
        )}
        <button className="pill grey" disabled={busy} onClick={onClose}>
          {w.cancel}
        </button>
      </div>
    </Sheet>
  );
}

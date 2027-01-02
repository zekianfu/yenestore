import { useMemo, useRef, useState } from "react";
import { fieldLabel, kindFor, type PriceUnit, useKinds } from "../lib/kinds";
import type { Nav } from "../App";
import { Icon, ProductArt } from "../components/Icon";
import {
  api,
  ApiError,
  type CatalogueSetup,
  type ManageProduct,
  type ManageProductRow,
  type Me,
  type ProductStatus,
} from "../lib/api";
import { t } from "../lib/i18n";
import { tds } from "../lib/i18n-deals";
import { tm } from "../lib/i18n-money";
import { useLoad, useOffFeatures } from "../lib/load";
import { etb } from "../lib/money";
import { uploadPhoto } from "../lib/photo";
import { haptic, hapticNotify } from "../lib/telegram";
import { Chev, Failed, Fab, Loading, Notice, PageTitle, SearchButton } from "./common";
import { combos, fromSantim, keyOf, remapRows, toSantim, type Row } from "../lib/variants";
import { SaleTag } from "../components/Price";
import { allowLeave, useLeaveGuard } from "../lib/leave-guard";
import { tw } from "../lib/i18n-find-team";
import { Field } from "./FormParts";
import { PostItemSheet } from "./ChannelViews";
import { usePostPlaces } from "../lib/channels";
import { PostsWaiting } from "./PostViews";
import { CopiedNotice, CopyProduct } from "./CategoryViews";

// ── Product list ─────────────────────────────────────────────

/** The owner's products: newest changes first, with stock warnings. */
export function ProductsView({ code, me, nav }: { code: string; me: Me; nav: Nav }) {
  const w = t();
  const addingOff = useOffFeatures().has("products");
  const [status, setStatus] = useState<"" | "active" | "hidden">("");
  const role = me.shops.find((s) => s.code === code)?.role;
  const canEdit = role === "owner" || role === "manager";
  const list = useLoad(() => {
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    return api<{ products: ManageProductRow[] }>(`/manage/${code}/products?${params}`);
  }, [code, status]);
  const setup = useLoad(() => api<CatalogueSetup>(`/manage/${code}/catalogue`), [code]);

  if (list.error && !list.data) return <Failed text={list.error} retry={list.reload} />;

  return (
    <div className="app">
      <PageTitle
        text={w.products}
        right={<SearchButton onClick={() => nav.go({ name: "manageSearch", code })} />}
      />
      {canEdit && addingOff && <Notice text={w.addingProductsPaused} />}
      {canEdit && list.data && (
        <PostsWaiting code={code} nav={nav} always={!status && list.data.products.length === 0} />
      )}
      <div className="seg">
        {(["", "active", "hidden"] as const).map((s) => (
          <button key={s || "all"} className={status === s ? "s" : ""} onClick={() => setStatus(s)}>
            {s === "" ? w.all : s === "active" ? w.inShopFilter : w.hiddenFilter}
          </button>
        ))}
      </div>

      {!list.data ? (
        <Loading />
      ) : list.data.products.length === 0 ? (
        <p className="empty">{status ? w.noResults : w.noProductsYet}</p>
      ) : (
        // Each product in its own card, with its photo (owner, 27 Dec).
        <div className="cards">
          {list.data.products.map((p) => (
            <div className="g" key={p.publicId}>
              <OwnerProductRow p={p} type={setup.data?.type ?? "general"} code={code} nav={nav} />
            </div>
          ))}
        </div>
      )}
      {canEdit && (
        <Fab
          label={w.addProduct}
          aboveTabs
          disabled={addingOff}
          onClick={() => nav.go({ name: "manageProduct", code })}
        />
      )}
    </div>
  );
}

/** One product in the owner's lists: photo, name, price, stock, and any label. */
export function OwnerProductRow({
  p,
  type,
  code,
  nav,
}: {
  p: ManageProductRow;
  type: CatalogueSetup["type"];
  code: string;
  nav: Nav;
}) {
  const w = t();
  const kinds = useKinds();
  // "Ask the seller" items (cars, houses) have no stock to show.
  const stocked = kindFor(type, kinds)?.mode !== "ask";
  return (
    <button
      className="ci"
      style={{ width: "100%", textAlign: "left" }}
      onClick={() => nav.go({ name: "manageProduct", code, id: p.publicId })}
    >
      <div className="ph" style={{ display: "grid", placeItems: "center" }}>
        <ProductArt src={p.photo} type={type} size={26} />
      </div>
      <div className="m">
        <div className="n">
          {p.name}
          <SaleTag inline pct={p.salePct} />
        </div>
        <div className="v">
          {p.priceFrom === null
            ? "—"
            : p.priceFrom === p.priceTo
              ? etb(p.priceFrom)
              : `${w.from} ${etb(p.priceFrom)}`}
          {stocked && p.status === "active" && p.available > 0 ? ` · ${w.nInStock(p.available)}` : ""}
          {/* Which versions need stock, in orange in the grey line: the total above stays true. */}
          {p.status === "active" && p.available > 0 && p.soldOutCount > 0 ? (
            <span className="low"> · {w.nSoldOut(p.soldOutCount)}</span>
          ) : p.status === "active" && p.available > 0 && p.lowCount > 0 ? (
            <span className="low"> · {w.nRunningLow(p.lowCount)}</span>
          ) : null}
        </div>
      </div>
      <div style={{ display: "grid", gap: 4, justifyItems: "end", flex: "none" }}>
        {p.hiddenByYeneStore ? (
          <span className="cp no">{w.hiddenByYeneStore}</span>
        ) : p.status !== "active" ? (
          <span className="cp">{w.productStatus[p.status]}</span>
        ) : p.available <= 0 ? (
          <span className="cp no">{w.soldOut}</span>
        ) : null}
      </div>
      <Chev />
    </button>
  );
}

// ── Add and edit ─────────────────────────────────────────────

/** Product editor (picture 3, screen 4). Without an id it adds a new product. */
export function ProductEditView({
  code,
  id,
  start,
  copied,
  me,
  nav,
  onDone,
}: {
  code: string;
  id?: string;
  /** Just made with "Copy this product": how many photos could not be copied. */
  copied?: number;
  /** The name a new product starts with ("What people search for"). */
  start?: string;
  me: Me;
  nav: Nav;
  /** Opened from the setup checklist: saving goes on to the next step instead of back. */
  onDone?: () => Promise<void>;
}) {
  const setup = useLoad(() => api<CatalogueSetup>(`/manage/${code}/catalogue`), [code]);
  const product = useLoad(
    () => (id ? api<ManageProduct>(`/manage/${code}/products/${id}`) : Promise.resolve(null)),
    [code, id],
  );
  if (setup.error && !setup.data) return <Failed text={setup.error} retry={setup.reload} />;
  if (product.error && !product.data) return <Failed text={product.error} retry={product.reload} />;
  if (!setup.data || (id && !product.data)) return <Loading />;
  const role = me.shops.find((s) => s.code === code)?.role;
  return (
    <Editor
      // A reload (after "stock changed" or another editor's save) starts the form again.
      key={product.data ? `${product.data.version}|${JSON.stringify(product.data.variants)}` : "new"}
      code={code}
      setup={setup.data}
      product={product.data}
      startName={start}
      copied={copied}
      canEdit={role === "owner" || role === "manager"}
      isOwner={role === "owner"}
      nav={nav}
      reload={product.reload}
      onDone={onDone}
    />
  );
}

function initialState(setup: CatalogueSetup, p: ManageProduct | null) {
  const names = setup.options.length ? setup.options : (p?.optionNames ?? []);
  const values: Record<string, string[]> = Object.fromEntries(names.map((n) => [n, [] as string[]]));
  const rows: Record<string, Row> = {};
  for (const v of p?.variants ?? []) {
    const byName = Object.fromEntries((p?.optionNames ?? []).map((n, i) => [n, v.options[i]!]));
    for (const n of p?.optionNames ?? []) {
      const list = (values[n] ??= []);
      if (!list.some((x) => x.toLowerCase() === byName[n]!.toLowerCase())) list.push(byName[n]!);
    }
    const used = names.filter((n) => byName[n] !== undefined);
    rows[keyOf(used.map((n) => byName[n]!))] = {
      id: v.id,
      price: fromSantim(v.priceSantim),
      was: v.wasPriceSantim ? fromSantim(v.wasPriceSantim) : "",
      stock: String(v.onHand),
      seen: v.onHand,
      held: v.held,
    };
  }
  // Combinations the product never had stay hidden until the owner shows them.
  const used = names.filter((n) => values[n]!.length > 0);
  const hidden = new Set(
    p
      ? combos(used.map((n) => values[n]!))
          .map(keyOf)
          .filter((k) => !(k in rows))
      : [],
  );
  return { names, values, rows, hidden };
}

function Editor({
  code,
  setup,
  product,
  startName,
  copied,
  canEdit,
  isOwner,
  nav,
  reload,
  onDone,
}: {
  code: string;
  setup: CatalogueSetup;
  product: ManageProduct | null;
  startName?: string;
  copied?: number;
  canEdit: boolean;
  isOwner: boolean;
  nav: Nav;
  reload: () => void;
  onDone?: () => Promise<void>;
}) {
  const w = t();
  const m = tm();
  const start = useMemo(() => initialState(setup, product), [setup, product]);
  const [name, setName] = useState(product?.name ?? startName ?? "");
  const [categoryId, setCategoryId] = useState<number | null>(product?.categoryId ?? null);
  const [categories, setCategories] = useState(setup.categories);
  const [newCategory, setNewCategory] = useState<string | null>(null);
  const [description, setDescription] = useState(product?.description ?? "");
  const [facts, setFacts] = useState<Record<string, string>>(product?.facts ?? {});
  const [shown, setShown] = useState<boolean>(product ? product.status === "active" : true);
  const [photos, setPhotos] = useState(product?.photos ?? []);
  const [selected, setSelected] = useState<string | null>(null);
  const [uploading, setUploading] = useState(0);
  const [names, setNames] = useState<string[]>(start.names);
  const [values, setValues] = useState(start.values);
  const [rows, setRows] = useState<Record<string, Row>>(start.rows);
  const [hidden, setHidden] = useState<Set<string>>(start.hidden);
  const [typing, setTyping] = useState<Record<string, string>>({});
  const [newOption, setNewOption] = useState("");
  const [notice, setNotice] = useState<{ text: string; error?: boolean; reload?: boolean } | null>(null);
  const places = usePostPlaces(code, canEdit && !product);
  const [added, setAdded] = useState<Parameters<typeof PostItemSheet>[0]["item"] | null>(null);
  const [busy, setBusy] = useState(false);
  const [askingDelete, setAskingDelete] = useState(false);
  /**
   * What one costs the shop. The server sends it only to those who may see it. Versions that cost
   * different amounts are changed on the Stock page, one by one.
   */
  const known = product?.variants.map((v) => v.costSantim) ?? [];
  const seesCost = product ? known.some((c) => c !== undefined) : isOwner;
  const oneCost = known.every((c) => c === known[0]);
  const [cost, setCost] = useState(known[0] == null ? "" : fromSantim(known[0]));
  /** The "before discount" inputs show once the owner asks, or when a version already has one. */
  const [sale, setSale] = useState(() => Object.values(start.rows).some((r) => r.was));
  const fileInput = useRef<HTMLInputElement>(null);

  // Cars, rentals and houses (kinds.png): one listing is one thing, so no versions and no stock.
  const ask = setup.kind?.mode === "ask";
  const editsCost = seesCost && oneCost && !ask;
  const units = setup.kind?.units ?? ["item"];
  // A product whose unit the kind no longer offers starts on the kind's first unit, so it can
  // still be saved (the picker is hidden when only one unit is left).
  const [priceUnit, setPriceUnit] = useState<PriceUnit>(
    product?.priceUnit && units.includes(product.priceUnit) ? product.priceUnit : (units[0] ?? "item"),
  );
  const ownOptions = setup.options.length === 0 && !ask;
  const used = names.filter((n) => (values[n]?.length ?? 0) > 0);
  const all = combos(used.map((n) => values[n]!));
  const visible = all.filter((c) => !hidden.has(keyOf(c)));
  // What is on the page now, against what it opened with: Back asks first when they differ.
  const snapshot = JSON.stringify([
    name,
    categoryId,
    description,
    facts,
    shown,
    photos.map((x) => x.key),
    names,
    values,
    rows,
    [...hidden],
    sale,
    cost,
    priceUnit,
  ]);
  const [opened] = useState(snapshot);
  useLeaveGuard(canEdit && !busy && added === null && snapshot !== opened);
  const first = visible.map((c) => rows[keyOf(c)]).find(Boolean);
  const rowFor = (c: string[]): Row => rows[keyOf(c)] ?? { price: first?.price ?? "", stock: "0", held: 0 };
  const setRow = (c: string[], patch: Partial<Row>) =>
    setRows((r) => ({ ...r, [keyOf(c)]: { ...rowFor(c), ...patch } }));

  /**
   * When an option starts or stops being used, every row's key changes. Carry the rows over, so
   * existing versions keep their id, price and stock (giving a phone sold by storage its first
   * colour must not switch off every version it already has).
   */
  const remap = (toUsed: string[], fill: Record<string, string>) => {
    const next = remapRows(rows, hidden, new Set(visible.map(keyOf)), used, toUsed, fill);
    setRows(next.rows);
    setHidden(next.hidden);
  };

  const addValue = (option: string, raw: string) => {
    const v = raw.trim().replace(/\s+/g, " ").slice(0, 40);
    const list = values[option] ?? [];
    if (!v || list.length >= 12 || list.some((x) => x.toLowerCase() === v.toLowerCase())) return;
    haptic();
    if (list.length === 0)
      remap(
        names.filter((n) => n === option || used.includes(n)),
        { [option]: v },
      );
    setValues({ ...values, [option]: [...list, v] });
    setTyping((s) => ({ ...s, [option]: "" }));
  };
  const removeValue = (option: string, v: string) => {
    const list = (values[option] ?? []).filter((x) => x !== v);
    if (list.length === 0)
      remap(
        used.filter((n) => n !== option),
        {},
      );
    setValues({ ...values, [option]: list });
  };

  const pickPhotos = async (files: FileList | null) => {
    if (!files) return;
    const room = setup.maxPhotos - photos.length - uploading;
    const list = Array.from(files).slice(0, Math.max(0, room));
    setNotice(null);
    setUploading((n) => n + list.length);
    // A few at a time, so a slow connection isn't flooded.
    const queue = [...list];
    const worker = async () => {
      for (let file = queue.shift(); file; file = queue.shift()) {
        try {
          const up = await uploadPhoto(code, file);
          setPhotos((p) => [...p, { key: up.key, url: up.preview }]);
        } catch (err) {
          setNotice({ text: err instanceof Error ? err.message : String(err), error: true });
        } finally {
          setUploading((n) => n - 1);
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  };

  const addCategory = async () => {
    const n = newCategory?.trim();
    if (!n) return;
    try {
      const cat = await api<{ id: number; name: string }>(`/manage/${code}/categories`, {
        body: { name: n },
      });
      setCategories((c) => [...c, cat]);
      setCategoryId(cat.id);
      setNewCategory(null);
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : String(err), error: true });
    }
  };

  const remove = async () => {
    if (!product) return;
    setBusy(true);
    setNotice(null);
    haptic("medium");
    try {
      await api(`/manage/${code}/products/${product.publicId}`, { method: "DELETE" });
      hapticNotify("success");
      allowLeave();
      nav.back();
    } catch (err) {
      hapticNotify("error");
      setAskingDelete(false);
      window.scrollTo(0, 0);
      setNotice({ text: err instanceof Error ? err.message : String(err), error: true });
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setNotice(null);
    let wasWrong = false;
    const costSantim = /^\s*$/.test(cost) ? null : /^[\s0.,]+$/.test(cost) ? 0 : toSantim(cost);
    if (editsCost && cost.trim() && costSantim === null) {
      window.scrollTo(0, 0);
      return setNotice({ text: m.costWrong, error: true });
    }
    const variants = visible.map((c) => {
      const r = rowFor(c);
      const priceSantim = toSantim(r.price);
      const typed = sale ? (r.was ?? "").trim() : "";
      const wasPriceSantim = typed ? toSantim(typed) : null;
      if (typed && (wasPriceSantim === null || priceSantim === null || wasPriceSantim <= priceSantim))
        wasWrong = true;
      return {
        ...(r.id !== undefined ? { id: r.id, onHandSeen: r.seen } : {}),
        options: c,
        priceSantim,
        wasPriceSantim,
        ...(editsCost ? { costSantim } : {}),
        onHand: Math.max(0, Math.floor(Number(r.stock) || 0)),
      };
    });
    if (variants.length === 0 || variants.some((v) => v.priceSantim === null)) {
      window.scrollTo(0, 0);
      return setNotice({ text: w.priceMissing, error: true });
    }
    if (wasWrong) {
      window.scrollTo(0, 0);
      return setNotice({ text: w.wasTooLow, error: true });
    }
    const status: ProductStatus = shown ? "active" : product?.status === "draft" ? "draft" : "hidden";
    const body = {
      name,
      categoryId,
      description: description.trim() || null,
      facts,
      optionNames: used,
      variants,
      photos: photos.map((p) => p.key),
      status,
      priceUnit,
      ...(product ? { version: product.version } : {}),
    };
    setBusy(true);
    haptic("medium");
    try {
      if (product) {
        await api(`/manage/${code}/products/${product.publicId}`, { method: "PUT", body });
      } else {
        const made = await api<ManageProduct>(`/manage/${code}/products`, { body });
        // Shown to buyers now: it can go to the shop's channel straight away (ChannelViews.tsx).
        if (!onDone && made.status === "active" && places.length && made.variants.some((v) => v.onHand > 0)) {
          const prices = made.variants.map((v) => v.priceSantim);
          hapticNotify("success");
          allowLeave();
          setAdded({
            publicId: made.publicId,
            name: made.name,
            photo: made.photos[0]?.url ?? null,
            low: Math.min(...prices),
            high: Math.max(...prices),
          });
          return;
        }
      }
      hapticNotify("success");
      allowLeave();
      // In setup, stay busy until the next step opens, so a second tap can't add it twice.
      if (onDone) await onDone();
      else nav.back();
    } catch (err) {
      hapticNotify("error");
      // The message is shown at the top of the page.
      window.scrollTo(0, 0);
      setNotice({
        text: err instanceof Error ? err.message : String(err),
        error: true,
        // Stock moved while editing: offer to load the current numbers.
        reload:
          Boolean(product) &&
          err instanceof ApiError &&
          (err.code === "stock_changed" || err.code === "conflict"),
      });
    } finally {
      setBusy(false);
    }
  };

  const sel = photos.findIndex((p) => p.key === selected);

  return (
    <div className="app" style={{ paddingBottom: canEdit ? 120 : 40 }}>
      <PageTitle text={product ? w.editProduct : w.newProduct} />
      {copied !== undefined && <CopiedNotice missing={copied} />}
      {product?.hiddenByYeneStore && <Notice text={w.hiddenByYeneStoreNote(product.hiddenReason)} error />}
      {notice && (
        <>
          <Notice text={notice.text} error={notice.error} />
          {notice.reload && (
            <div style={{ padding: "0 20px 12px" }}>
              <button className="linkb" onClick={reload}>
                {t().tryAgain}
              </button>
            </div>
          )}
        </>
      )}

      <div className="pstrip">
        {photos.map((p, i) => (
          <button
            key={p.key}
            className={`pthumb${selected === p.key ? " sel" : ""}`}
            onClick={() => setSelected(selected === p.key ? null : p.key)}
            disabled={!canEdit}
          >
            {p.url ? <img src={p.url} alt="" /> : <ProductArt type={setup.type} size={30} />}
            {i === 0 && <span className="main">{w.mainPhoto}</span>}
          </button>
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          <div key={`u${i}`} className="pthumb skel">
            {w.uploading}
          </div>
        ))}
        {canEdit && photos.length + uploading < setup.maxPhotos && (
          <button className="pthumb add" onClick={() => fileInput.current?.click()}>
            <Icon name="camera" size={22} />
            {w.photo}
          </button>
        )}
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            void pickPhotos(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {sel >= 0 && (
        <div className="pactions">
          {sel > 0 && (
            <button
              onClick={() => {
                setPhotos((p) => [p[sel]!, ...p.filter((_, i) => i !== sel)]);
                setSelected(null);
              }}
            >
              {w.makeMain}
            </button>
          )}
          <button
            style={{ color: "var(--red)" }}
            onClick={() => {
              setPhotos((p) => p.filter((_, i) => i !== sel));
              setSelected(null);
            }}
          >
            {w.remove}
          </button>
        </div>
      )}

      <div className="fqs">
        <Field label={w.name} htmlFor="pe-name">
          <input
            id="pe-name"
            className="fq-in"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            disabled={!canEdit}
          />
        </Field>
        <Field label={w.category} optional htmlFor="pe-category">
          <select
            id="pe-category"
            className={`fq-in${categoryId ? " set" : ""}`}
            value={newCategory !== null ? "new" : (categoryId ?? "")}
            disabled={!canEdit}
            onChange={(e) => {
              if (e.target.value === "new") return setNewCategory("");
              setNewCategory(null);
              setCategoryId(e.target.value ? Number(e.target.value) : null);
            }}
          >
            <option value="">{w.noCategory}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value="new">{w.newCategory}</option>
          </select>
          {newCategory !== null && (
            <div className="fq-row">
              <input
                autoFocus
                className="fq-in"
                aria-label={w.categoryPrompt}
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder={w.categoryPrompt}
                maxLength={60}
                onKeyDown={(e) => e.key === "Enter" && void addCategory()}
              />
              <button className="fq-add" onClick={() => void addCategory()}>
                {w.addValue}
              </button>
            </div>
          )}
        </Field>
        {setup.fields.map((f) => (
          <Field key={f.key} label={fieldLabel(f)} optional htmlFor={`pe-f-${f.key}`}>
            {f.choices ? (
              <select
                id={`pe-f-${f.key}`}
                className={`fq-in${facts[f.key] ? " set" : ""}`}
                value={facts[f.key] ?? ""}
                disabled={!canEdit}
                onChange={(e) => setFacts((x) => ({ ...x, [f.key]: e.target.value }))}
              >
                <option value="">{w.choose}</option>
                {[...new Set([...(facts[f.key] ? [facts[f.key]!] : []), ...f.choices])].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={`pe-f-${f.key}`}
                className="fq-in"
                value={facts[f.key] ?? ""}
                onChange={(e) => setFacts((x) => ({ ...x, [f.key]: e.target.value }))}
                maxLength={120}
                disabled={!canEdit}
              />
            )}
          </Field>
        ))}
      </div>

      {names.map((option) => (
        <div key={option}>
          <div className="gl">{option}</div>
          <div className="g nt">
            <div className="vals">
              {(values[option] ?? []).map((v) => (
                <span className="val" key={v}>
                  {v}
                  {canEdit && (
                    <button aria-label={`${w.remove} ${v}`} onClick={() => removeValue(option, v)}>
                      <b>×</b>
                    </button>
                  )}
                </span>
              ))}
              {canEdit &&
                (setup.suggestions[option] ?? [])
                  .filter((s) => !(values[option] ?? []).some((v) => v.toLowerCase() === s.toLowerCase()))
                  .slice(0, 6)
                  .map((s) => (
                    <button className="val sug" key={s} onClick={() => addValue(option, s)}>
                      + {s}
                    </button>
                  ))}
            </div>
            {canEdit && (
              <div className="addv">
                <input
                  value={typing[option] ?? ""}
                  onChange={(e) => setTyping((s) => ({ ...s, [option]: e.target.value }))}
                  placeholder={w.valueHint}
                  maxLength={40}
                  onKeyDown={(e) => e.key === "Enter" && addValue(option, typing[option] ?? "")}
                />
                <button onClick={() => addValue(option, typing[option] ?? "")}>{w.addValue}</button>
              </div>
            )}
          </div>
        </div>
      ))}
      {ownOptions && canEdit && names.length < 2 && (
        <div className="g nt">
          <div className="addv" style={{ paddingTop: 12 }}>
            <input
              value={newOption}
              onChange={(e) => setNewOption(e.target.value)}
              placeholder={w.addOption}
              maxLength={30}
            />
            <button
              onClick={() => {
                const n = newOption.trim();
                if (!n || names.some((x) => x.toLowerCase() === n.toLowerCase())) return;
                setNames((x) => [...x, n]);
                setValues((v) => ({ ...v, [n]: [] }));
                setNewOption("");
              }}
            >
              {w.addValue}
            </button>
          </div>
        </div>
      )}

      {used.length === 0 ? (
        <div className="fqs fq-tight">
          <Field label={w.price} htmlFor="pe-price">
            <input
              id="pe-price"
              className="fq-in"
              inputMode="decimal"
              value={rowFor([]).price}
              onChange={(e) => setRow([], { price: e.target.value })}
              placeholder="ETB"
              disabled={!canEdit}
            />
          </Field>
          {units.length > 1 ? (
            <Field label={w.priceUnitLabel}>
              <div className="seg fq-seg">
                {units.map((u) => (
                  <button
                    key={u}
                    className={priceUnit === u ? "s" : ""}
                    disabled={!canEdit}
                    onClick={() => setPriceUnit(u)}
                  >
                    {u === "day" ? w.unitDayOpt : u === "month" ? w.unitMonthOpt : w.unitItemOpt}
                  </button>
                ))}
              </div>
            </Field>
          ) : units[0] !== "item" ? (
            <Field label={w.priceUnitLabel}>
              <div className="fq-in fq-done">
                <span>{units[0] === "day" ? w.unitDayOpt : w.unitMonthOpt}</span>
              </div>
            </Field>
          ) : null}
          <Field label={w.wasLabel} optional hint={w.wasHint} htmlFor="pe-was">
            <input
              id="pe-was"
              className="fq-in"
              inputMode="decimal"
              value={rowFor([]).was ?? ""}
              onChange={(e) => {
                setSale(true);
                setRow([], { was: e.target.value });
              }}
              placeholder="ETB"
              disabled={!canEdit}
            />
          </Field>
          {!ask && (
            <Field
              label={w.stockLabel}
              htmlFor="pe-stock"
              hint={rowFor([]).held > 0 ? w.heldNote(rowFor([]).held) : undefined}
            >
              <input
                id="pe-stock"
                className="fq-in"
                inputMode="numeric"
                value={rowFor([]).stock}
                onChange={(e) => setRow([], { stock: e.target.value.replace(/\D/g, "") })}
                disabled={!canEdit}
              />
            </Field>
          )}
        </div>
      ) : (
        <>
          <div className="gl" style={{ display: "flex", justifyContent: "space-between" }}>
            <span>{w.priceAndStock}</span>
            {canEdit && visible.length > 1 && first && (
              <button
                className="linkb"
                style={{ fontSize: 13 }}
                onClick={() =>
                  setRows((r) => {
                    const next = { ...r };
                    for (const c of visible) next[keyOf(c)] = { ...rowFor(c), price: first.price };
                    return next;
                  })
                }
              >
                {w.samePrice}
              </button>
            )}
          </div>
          <div className="vhead">
            <span />
            <span>{w.price}</span>
            <span>{w.stockLabel}</span>
          </div>
          <div className="g nt">
            {visible.map((c) => {
              const r = rowFor(c);
              return (
                <div className="vrow" key={keyOf(c)}>
                  <div className="vn">
                    {c.join(" · ")}
                    {r.held > 0 && <small>{w.heldNote(r.held)}</small>}
                    {sale && (
                      <input
                        className="wasin"
                        inputMode="decimal"
                        value={r.was ?? ""}
                        placeholder={w.wasLabel}
                        aria-label={`${w.wasLabel}: ${c.join(" · ")}`}
                        onChange={(e) => setRow(c, { was: e.target.value })}
                        disabled={!canEdit}
                      />
                    )}
                  </div>
                  <input
                    inputMode="decimal"
                    value={r.price}
                    placeholder="ETB"
                    onChange={(e) => setRow(c, { price: e.target.value })}
                    disabled={!canEdit}
                  />
                  <input
                    className="qty"
                    inputMode="numeric"
                    value={r.stock}
                    onChange={(e) => setRow(c, { stock: e.target.value.replace(/\D/g, "") })}
                    disabled={!canEdit}
                  />
                  {canEdit && visible.length > 1 && (
                    <button
                      className="x"
                      aria-label={w.remove}
                      onClick={() => setHidden((h) => new Set(h).add(keyOf(c)))}
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {canEdit && (
            <div style={{ padding: "0 24px 12px" }}>
              <button className="linkb" style={{ fontSize: 15 }} onClick={() => setSale((s) => !s)}>
                {sale ? w.removeDiscount : w.addDiscount}
              </button>
              {sale && (
                <p className="gl" style={{ padding: "6px 0 0", margin: 0 }}>
                  {w.wasHint}
                </p>
              )}
            </div>
          )}
          {all.length > visible.length && canEdit && (
            // Combinations not sold yet, added back one at a time.
            <div className="vals" style={{ padding: "0 24px 16px" }}>
              {all
                .filter((c) => hidden.has(keyOf(c)))
                .map((c) => (
                  <button
                    key={keyOf(c)}
                    className="val sug"
                    onClick={() =>
                      setHidden((h) => {
                        const next = new Set(h);
                        next.delete(keyOf(c));
                        return next;
                      })
                    }
                  >
                    + {c.join(" · ")}
                  </button>
                ))}
            </div>
          )}
        </>
      )}

      {seesCost && !ask && (
        <div className="fqs fq-tight">
          <Field
            label={m.itemCost}
            optional
            htmlFor="pe-cost"
            hint={oneCost ? m.itemCostNote : m.costsDiffer}
          >
            <input
              id="pe-cost"
              className="fq-in"
              inputMode="decimal"
              autoComplete="off"
              value={oneCost ? cost : ""}
              onChange={(e) => setCost(e.target.value)}
              placeholder="ETB"
              disabled={!canEdit || !oneCost}
            />
          </Field>
        </div>
      )}

      <div className="fqs fq-tight">
        <Field label={w.description} optional htmlFor="pe-about">
          <textarea
            id="pe-about"
            className="fq-in fq-area"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={w.descriptionHint}
            maxLength={4000}
            disabled={!canEdit}
          />
        </Field>
      </div>

      <div className="g nt">
        <div className="it">
          <span>{w.showInShop}</span>
          <button
            className={`tgl${shown ? " on" : ""}`}
            role="switch"
            aria-checked={shown}
            aria-label={w.showInShop}
            disabled={!canEdit}
            onClick={() => setShown((s) => !s)}
          >
            <i />
          </button>
        </div>
      </div>
      {!shown && (
        <p className="gl" style={{ marginTop: -10 }}>
          {w.showInShopNote}
        </p>
      )}

      {product && (
        <div className="g">
          <button
            className="it tall"
            onClick={() =>
              nav.go({ name: "manageEasyFind", code, id: product.publicId, title: product.name })
            }
          >
            <div className="tile" style={{ background: "#2a78c0" }}>
              <Icon name="search" size={18} />
            </div>
            <span>
              {tw().easy}
              <small className="sub">{tw().easySub}</small>
            </span>
            <Chev />
          </button>
        </div>
      )}

      {canEdit && product && (
        <div className="g">
          <button
            className="it"
            onClick={() => nav.go({ name: "manageWholesale", code, id: product.publicId })}
          >
            <div className="tile" style={{ background: "#34c759" }}>
              <Icon name="tag" size={18} />
            </div>
            <span>{tds().wholesalePrices}</span>
            <Chev />
          </button>
        </div>
      )}

      {canEdit && product && (
        <CopyProduct
          code={code}
          hidden={product.hiddenByYeneStore}
          id={product.publicId}
          changed={snapshot !== opened}
          nav={nav}
          onError={(text) => {
            window.scrollTo(0, 0);
            setNotice({ text, error: true });
          }}
        />
      )}
      {canEdit && product && (
        // Deleting can't be undone (owner, 27 Dec): asked once more, in the row itself.
        <div className="g">
          {askingDelete ? (
            <div className="it tall">
              <span style={{ whiteSpace: "normal" }}>
                {product.status === "active" ? w.deleteProductAskShown : w.deleteProductAsk}
                <small className="sub" style={{ marginTop: 10 }}>
                  <button
                    className="linkb"
                    style={{ color: "var(--red)" }}
                    disabled={busy}
                    onClick={() => void remove()}
                  >
                    {busy ? w.loading : w.deleteYes}
                  </button>{" "}
                  <button className="linkb grey" disabled={busy} onClick={() => setAskingDelete(false)}>
                    {w.keepIt}
                  </button>
                </small>
              </span>
            </div>
          ) : (
            <button className="it" disabled={busy} onClick={() => setAskingDelete(true)}>
              <div className="tile" style={{ background: "#ff3b30" }}>
                <Icon name="trash" size={18} />
              </div>
              <span style={{ color: "var(--red)" }}>{w.deleteProduct}</span>
            </button>
          )}
        </div>
      )}

      {canEdit && (
        <div className="bar col">
          <button
            className="pill blue"
            disabled={busy || added !== null || uploading > 0 || name.trim().length < 2}
            onClick={() => void save()}
          >
            {busy ? w.loading : uploading > 0 ? w.uploading : onDone ? w.saveContinue : w.saveProduct}
          </button>
          {!busy && name.trim().length < 2 && <p>{w.needProductName}</p>}
        </div>
      )}
      {added && <PostItemSheet code={code} item={added} channels={places} onClose={nav.back} />}
    </div>
  );
}

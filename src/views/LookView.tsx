import { useRef, useState, type CSSProperties } from "react";
import { kindFor, kindName, useKinds } from "../lib/kinds";
import { ta } from "../lib/i18n-auctions";
import type { Nav } from "../App";
import { Icon } from "../components/Icon";
import { api, ApiError, type Look, type Me } from "../lib/api";
import { HEX_RE, accentFor, readable, textAccent, tint } from "../lib/colour";
import { useTheme } from "../lib/theme";
import { t } from "../lib/i18n";
import { td } from "../lib/i18n-desk";
import { tc } from "../lib/i18n-channels";
import { tca } from "../lib/i18n-catalogue";
import { tw } from "../lib/i18n-find-team";
import { tds } from "../lib/i18n-deals";
import { tp } from "../lib/i18n-page";
import { useLoad } from "../lib/load";
import { uploadLogo } from "../lib/photo";
import { haptic, hapticNotify, isInTelegram } from "../lib/telegram";
import { ts } from "../lib/i18n-sell";
import { Chev, Failed, Loading, Notice, PageTitle } from "./common";
import { initials } from "../lib/initials";
import { useLeaveGuard } from "../lib/leave-guard";
import { Switch } from "./DeliveryView";

const canEditIn = (me: Me, code: string) => {
  const role = me.shops.find((s) => s.code === code)?.role;
  return role === "owner" || role === "manager";
};

/** The Shop tab: the shop's own settings, one row each. Share kit and View my shop are in the menu. */
export function ManageShopView({ code, me, nav }: { code: string; me: Me; nav: Nav }) {
  const w = t();
  const shop = me.shops.find((s) => s.code === code);
  const editor = shop?.role === "owner" || shop?.role === "manager";
  const takesRequests = kindFor(shop?.type, useKinds())?.mode === "ask";
  const asks = useLoad(
    () => api<{ questions: number; problems: number }>(`/manage/${code}/asks`),
    [code],
  ).data;
  return (
    <div className="app">
      <PageTitle text={w.shopTab} />
      {shop?.status === "setup" && (
        <div className="g" style={{ marginTop: 12 }}>
          <button className="it" onClick={() => nav.go({ name: "manageSetup", code })}>
            <div className="tile" style={{ background: "#34c759" }}>
              <Icon name="check" size={18} />
            </div>
            <span>{w.setUpYourShop}</span>
            <Chev />
          </button>
        </div>
      )}
      <div className="g" style={{ marginTop: 12 }}>
        <button className="it" onClick={() => nav.go({ name: "manageQuestions", code })}>
          <div className="tile" style={{ background: "#34c759" }}>
            <Icon name="chat" size={18} />
          </div>
          <span>{ts().questions}</span>
          {asks && asks.questions > 0 && <em>{asks.questions}</em>}
          <Chev />
        </button>
        <button className="it" onClick={() => nav.go({ name: "manageProblems", code })}>
          <div className="tile" style={{ background: "#ff3b30" }}>
            <Icon name="alert" size={18} />
          </div>
          <span>{ts().orderProblems}</span>
          {asks && asks.problems > 0 && <em>{asks.problems}</em>}
          <Chev />
        </button>
      </div>
      <div className={editor ? "g" : undefined}>
        {editor && (
          <button className="it" onClick={() => nav.go({ name: "managePage", code })}>
            <div className="tile" style={{ background: "#2a78c0" }}>
              <Icon name="list" size={18} />
            </div>
            <span>{tp().shopPage}</span>
            <Chev />
          </button>
        )}
        {editor && (
          <button className="it" onClick={() => nav.go({ name: "manageCustomers", code })}>
            <div className="tile" style={{ background: "#5856d6" }}>
              <Icon name="people" size={18} />
            </div>
            <span>{tp().customers}</span>
            <Chev />
          </button>
        )}
        {editor && shop?.status !== "setup" && (
          <button className="it" onClick={() => nav.go({ name: "manageChannels", code })}>
            <div className="tile" style={{ background: "#34c759" }}>
              <Icon name="megaphone" size={18} />
            </div>
            <span>{tc().title}</span>
            <Chev />
          </button>
        )}
        {editor && shop?.status !== "setup" && (
          <button className="it" onClick={() => nav.go({ name: "manageAuctions", code })}>
            <div className="tile" style={{ background: "#af52de" }}>
              <Icon name="gavel" size={18} />
            </div>
            <span>{ta().auctions}</span>
            <Chev />
          </button>
        )}
        {/* Cars, rentals and houses take no orders, so nobody can buy them together. */}
        {editor && shop?.status !== "setup" && !takesRequests && (
          <button className="it" onClick={() => nav.go({ name: "manageGroups", code })}>
            <div className="tile" style={{ background: "#30b0c7" }}>
              <Icon name="people" size={18} />
            </div>
            <span>{ta().together}</span>
            <Chev />
          </button>
        )}
        {editor && shop?.status !== "setup" && (
          <button className="it" onClick={() => nav.go({ name: "manageSearches", code })}>
            <div className="tile" style={{ background: "#007aff" }}>
              <Icon name="search" size={18} />
            </div>
            <span>{tw().title}</span>
            <Chev />
          </button>
        )}
        {editor && (
          <button className="it" onClick={() => nav.go({ name: "manageCategories", code })}>
            <div className="tile" style={{ background: "#ff2d55" }}>
              <Icon name="grid" size={18} />
            </div>
            <span>{tca().categories}</span>
            <Chev />
          </button>
        )}
        {editor && (
          <button className="it" onClick={() => nav.go({ name: "manageCodes", code })}>
            <div className="tile" style={{ background: "#ff9500" }}>
              <Icon name="tag" size={18} />
            </div>
            <span>{tp().discountCodes}</span>
            <Chev />
          </button>
        )}
        {editor && shop?.status !== "setup" && (
          <button className="it" onClick={() => nav.go({ name: "manageDeals", code })}>
            <div className="tile" style={{ background: "var(--dealtile)" }}>
              <Icon name="clock" size={18} />
            </div>
            <span>{tds().dealsDay}</span>
            <Chev />
          </button>
        )}
        {editor && shop?.status !== "setup" && (
          <button className="it" onClick={() => nav.go({ name: "manageEarn", code })}>
            <div className="tile" style={{ background: "#34c759" }}>
              <Icon name="share" size={18} />
            </div>
            <span>{tds().shareEarn}</span>
            <Chev />
          </button>
        )}
        {isInTelegram() && (
          <button className="it" onClick={() => nav.go({ name: "computers" })}>
            <div className="tile" style={{ background: "#8e8e93" }}>
              <Icon name="device" size={18} />
            </div>
            <span>{td().onComputer}</span>
            <Chev />
          </button>
        )}
      </div>
      <div className="g">
        <button className="it" onClick={() => nav.go({ name: "manageLook", code })}>
          <div className="tile" style={{ background: "#ff2d55" }}>
            <Icon name="brush" size={18} />
          </div>
          <span>{w.look}</span>
          <Chev />
        </button>
        <button className="it" onClick={() => nav.go({ name: "manageDelivery", code })}>
          <div className="tile" style={{ background: "#ff9500" }}>
            <Icon name="truck" size={18} />
          </div>
          <span>{w.deliveryAndPickup}</span>
          <Chev />
        </button>
        {editor && (
          <button className="it" onClick={() => nav.go({ name: "manageContact", code })}>
            <div className="tile" style={{ background: "#34c759" }}>
              <Icon name="phone" size={18} />
            </div>
            <span>{w.setupContact}</span>
            <Chev />
          </button>
        )}
        {editor && (
          <button className="it" onClick={() => nav.go({ name: "managePolicies", code })}>
            <div className="tile" style={{ background: "#8e8e93" }}>
              <Icon name="doc" size={18} />
            </div>
            <span>{w.setupPolicies}</span>
            <Chev />
          </button>
        )}
        {shop && shop.status !== "setup" && (
          <button className="it" onClick={() => nav.go({ name: "managePause", code })}>
            <div className="tile" style={{ background: "#ff9f0a" }}>
              <Icon name="pause" size={18} />
            </div>
            <span>
              {w.pauseShop}
              {shop.status === "paused" && <small className="sub">{w.pausedShort}</small>}
            </span>
            <Chev />
          </button>
        )}
        {editor && shop && shop.status !== "setup" && (
          <button className="it" onClick={() => nav.go({ name: "managePost", code })}>
            <div className="tile" style={{ background: "#ff2d55" }}>
              <Icon name="people" size={18} />
            </div>
            <span>{w.postToFollowers}</span>
            <Chev />
          </button>
        )}
        {editor && shop && shop.status !== "setup" && (
          <button className="it" onClick={() => nav.go({ name: "manageVerify", code })}>
            <div className="tile" style={{ background: "#2A78C0" }}>
              <Icon name="check" size={18} />
            </div>
            <span>{w.verifiedBadge}</span>
            <Chev />
          </button>
        )}
        {editor && (
          <button className="it" onClick={() => nav.go({ name: "manageBlocks", code })}>
            <div className="tile" style={{ background: "#ff3b30" }}>
              <Icon name="block" size={18} />
            </div>
            <span>{w.blockedBuyers}</span>
            <Chev />
          </button>
        )}
        {shop?.role === "owner" && (
          <button className="it" onClick={() => nav.go({ name: "manageTeam", code })}>
            <div className="tile" style={{ background: "#5856d6" }}>
              <Icon name="people" size={18} />
            </div>
            <span>{w.team}</span>
            <Chev />
          </button>
        )}
      </div>
      {shop?.role === "owner" && <SearchListing code={code} />}
    </div>
  );
}

/** "Show my shop on Google" (owner only): search engines may list the shop and its items. */
function SearchListing({ code }: { code: string }) {
  const w = t();
  const loaded = useLoad(() => api<{ listed: boolean }>(`/manage/${code}/search`), [code]);
  const [listed, setListed] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const on = listed ?? loaded.data?.listed ?? null;
  if (on === null) return null;
  const change = async (next: boolean) => {
    setBusy(true);
    setError(null);
    setListed(next);
    try {
      const saved = await api<{ listed: boolean }>(`/manage/${code}/search`, {
        method: "PUT",
        body: { listed: next },
      });
      setListed(saved.listed);
      hapticNotify("success");
    } catch (err) {
      setListed(!next);
      hapticNotify("error");
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {error && <Notice text={error} error />}
      <div className="g" style={{ marginTop: 22 }}>
        <div className="it">
          <div className="tile" style={{ background: "#34c759" }}>
            <Icon name="search" size={18} />
          </div>
          <span>{w.showOnGoogle}</span>
          <Switch on={on} label={w.showOnGoogle} disabled={busy} onChange={change} />
        </div>
      </div>
      <p className="gl" style={{ marginTop: 7 }}>
        {w.showOnGoogleNote}
      </p>
    </>
  );
}

/** Look (picture 2 C): changes stay a draft with a live preview until Publish. */
export function LookView({
  code,
  me,
  onPublished,
  onContinue,
}: {
  code: string;
  me: Me;
  onPublished: (look: Look) => void;
  /** Opened from the setup checklist: publishing (or keeping the look) goes on to the next step. */
  onContinue?: () => Promise<void>;
}) {
  const look = useLoad(() => api<Look>(`/manage/${code}/look`), [code]);
  const [flash, setFlash] = useState<string | null>(null);
  if (look.error && !look.data) return <Failed text={look.error} retry={look.reload} />;
  if (!look.data) return <Loading />;
  return (
    <LookEditor
      // A publish or a reload starts the form again from what is live.
      key={look.data.version}
      code={code}
      look={look.data}
      canEdit={canEditIn(me, code)}
      flash={flash}
      reload={() => {
        setFlash(null);
        look.reload();
      }}
      onContinue={onContinue}
      onPublished={(next) => {
        setFlash(t().published);
        onPublished(next);
        // Start again from what was just published (its new version), with no second load.
        look.setData(next);
        void onContinue?.();
      }}
    />
  );
}

function LookEditor({
  code,
  look,
  canEdit,
  flash,
  reload,
  onPublished,
  onContinue,
}: {
  code: string;
  look: Look;
  canEdit: boolean;
  flash: string | null;
  reload: () => void;
  onPublished: (look: Look) => void;
  onContinue?: () => Promise<void>;
}) {
  const w = t();
  const [name, setName] = useState(look.name);
  const [type, setType] = useState(look.type);
  const kinds = useKinds();
  const [colour, setColour] = useState(look.accentColor);
  const [own, setOwn] = useState(look.readyColours.includes(look.accentColor) ? "" : look.accentColor);
  const [logo, setLogo] = useState(look.logo);
  const [welcome, setWelcome] = useState(look.welcomeText ?? "");
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean; reload?: boolean } | null>(
    flash ? { text: flash } : null,
  );
  const file = useRef<HTMLInputElement>(null);

  // The colour that will be published: a light one is darkened so white text stays readable.
  const picked = readable(HEX_RE.test(colour) ? colour : look.accentColor);
  const changed =
    name.trim() !== look.name ||
    type !== look.type ||
    picked.hex !== look.accentColor ||
    (logo?.key ?? null) !== (look.logo?.key ?? null) ||
    (welcome.trim() || null) !== look.welcomeText;
  useLeaveGuard(canEdit && changed && !busy);

  const pickLogo = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    setUploading(true);
    setNotice(null);
    try {
      const up = await uploadLogo(code, f);
      setLogo({ key: up.key, url: up.preview });
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : String(err), error: true });
    } finally {
      setUploading(false);
    }
  };

  const publish = async () => {
    setNotice(null);
    setBusy(true);
    haptic("medium");
    try {
      const next = await api<Look>(`/manage/${code}/look`, {
        method: "PUT",
        body: {
          version: look.version,
          name,
          type,
          accentColor: picked.hex,
          logo: logo?.key ?? null,
          welcomeText: welcome.trim() || null,
        },
      });
      hapticNotify("success");
      onPublished(next);
    } catch (err) {
      hapticNotify("error");
      window.scrollTo(0, 0);
      setNotice({
        text: err instanceof Error ? err.message : String(err),
        error: true,
        reload: err instanceof ApiError && err.code === "conflict",
      });
    } finally {
      setBusy(false);
    }
  };

  const theme = useTheme();
  // As buyers will see it in the look in use now (dark lifts very dark colours, lib/colour.ts).
  const previewAccent = accentFor(picked.hex, theme);
  const previewVars = {
    "--a": previewAccent,
    "--a-ink": textAccent(picked.hex, theme),
    "--at": tint(previewAccent, theme),
  } as CSSProperties;
  const shownName = name.trim() || look.name;

  return (
    <div className="app" style={{ paddingBottom: canEdit ? 140 : 40 }}>
      <PageTitle text={w.look} />
      {notice && (
        <>
          <Notice text={notice.text} error={notice.error} />
          {notice.reload && (
            <div style={{ padding: "0 20px 12px" }}>
              <button className="linkb" onClick={reload}>
                {w.tryAgain}
              </button>
            </div>
          )}
        </>
      )}

      <div className="gl">{w.livePreview}</div>
      <div className="lookpv" style={previewVars} aria-label={w.livePreview}>
        {/* The same profile buyers see (TikTok style): round picture, then the name. */}
        <header className="shop-head tt">
          <div className={`logo${logo?.url ? " pic" : ""}`}>
            {logo?.url ? <img src={logo.url} alt="" /> : initials(shownName)}
          </div>
          <h1>{shownName}</h1>
        </header>
        {welcome.trim() && <p className="shop-welcome">{welcome.trim()}</p>}
        <div className="search">
          <Icon name="search" size={17} />
          <span>{w.search}</span>
        </div>
        <div style={{ padding: "0 16px 16px" }}>
          <div className="pill blue">{w.previewButton}</div>
        </div>
      </div>

      <div className="gl">{w.logo}</div>
      <div className="g">
        <div className="it">
          <div className={`logo round${logo?.url ? " pic" : ""}`} style={{ marginBottom: 0, ...previewVars }}>
            {logo?.url ? <img src={logo.url} alt="" /> : initials(shownName)}
          </div>
          <span style={{ color: "var(--grey2)" }}>
            {uploading ? w.uploading : logo ? w.logoSet : w.noLogo}
          </span>
          {canEdit && (
            <>
              {logo && !uploading && (
                <button className="linkb" style={{ color: "var(--red)" }} onClick={() => setLogo(null)}>
                  {w.remove}
                </button>
              )}
              <button className="linkb" disabled={uploading} onClick={() => file.current?.click()}>
                {logo ? w.changeLogo : w.addLogo}
              </button>
            </>
          )}
        </div>
      </div>
      <p className="gl" style={{ marginTop: -10 }}>
        {w.logoNote}
      </p>
      <input
        ref={file}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          void pickLogo(e.target.files);
          e.target.value = "";
        }}
      />

      <div className="g">
        <label className="it">
          <label>{w.shopName}</label>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} disabled={!canEdit} />
        </label>
      </div>

      <div className="gl">{w.colour}</div>
      <div className="g">
        <div className="swatches">
          {look.readyColours.map((c) => (
            <button
              key={c}
              className={`swatch${picked.hex === c ? " s" : ""}`}
              style={{ background: c, outlineColor: picked.hex === c ? c : "transparent" }}
              aria-label={c}
              aria-pressed={picked.hex === c}
              disabled={!canEdit}
              onClick={() => {
                setColour(c);
                setOwn("");
              }}
            />
          ))}
        </div>
        <label className="it">
          <label>{w.ownColour}</label>
          <input
            value={own}
            placeholder="#2A78C0"
            maxLength={7}
            autoCapitalize="characters"
            disabled={!canEdit}
            onChange={(e) => {
              const v = e.target.value.trim();
              const hex = v.startsWith("#") ? v : `#${v}`;
              setOwn(v);
              if (HEX_RE.test(hex)) setColour(hex.toUpperCase());
            }}
          />
          <i className="dot" style={{ background: picked.hex }} />
        </label>
      </div>
      {picked.darkened && (
        <p className="gl" style={{ marginTop: -10 }}>
          {w.colourDarkened(picked.hex)}
        </p>
      )}

      <div className="gl">{w.shopType}</div>
      <div className="g">
        {(kinds ?? [])
          .filter((k) => k.signup || k.key === look.type)
          .filter((k) => !look.typeLocked || k.key === look.type)
          .map((k) => (
            <button
              key={k.key}
              className="it"
              aria-pressed={type === k.key}
              disabled={!canEdit || look.typeLocked}
              onClick={() => setType(k.key)}
            >
              <div className="tile" style={{ background: k.colour }}>
                <Icon name={k.icon} size={17} />
              </div>
              <span>{kindName(k.key, kinds)}</span>
              {type === k.key && (
                <div className="ck">
                  <Icon name="check" size={20} />
                </div>
              )}
            </button>
          ))}
      </div>
      <p className="gl" style={{ marginTop: -6 }}>
        {look.typeLocked ? w.typeLocked : w.typeNote}
      </p>

      <div className="gl">{w.welcomeWords}</div>
      <div className="g">
        <label className="it">
          <textarea
            value={welcome}
            onChange={(e) => setWelcome(e.target.value)}
            maxLength={280}
            rows={3}
            placeholder={w.welcomeHint}
            disabled={!canEdit}
          />
        </label>
      </div>
      <p className="gl" style={{ marginTop: -10, textAlign: "right" }}>
        {welcome.trim().length} / 280
      </p>

      {canEdit && (
        <div className="bar col">
          {/* From the checklist, an unchanged look needs no publish: Continue goes on. */}
          {onContinue && !changed ? (
            <button className="pill blue" disabled={busy || uploading} onClick={() => void onContinue()}>
              {uploading ? w.uploading : w.continue}
            </button>
          ) : (
            <>
              <p>{name.trim().length < 2 ? w.needShopName : changed ? w.unpublished : w.nothingToPublish}</p>
              <button
                className="pill blue"
                style={previewVars}
                disabled={!changed || busy || uploading || name.trim().length < 2}
                onClick={() => void publish()}
              >
                {busy ? w.loading : uploading ? w.uploading : onContinue ? w.saveContinue : w.publish}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

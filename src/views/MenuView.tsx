import { td } from "../lib/i18n-desk";
import { useState } from "react";
import type { Nav, Route } from "../App";
import { Icon } from "../components/Icon";
import { api, buyersCanSee, type Me } from "../lib/api";
import { LANGUAGES, language, t } from "../lib/i18n";
import { tw } from "../lib/i18n-find-team";
import { tds } from "../lib/i18n-deals";
import { initials } from "../lib/initials";
import { manageHome } from "../lib/start-stack";
import { shareCard } from "../lib/share";
import { ts } from "../lib/i18n-sell";
import { tb } from "../lib/i18n-buy";
import { useLoad, useOffFeatures } from "../lib/load";
import { askToMessage, haptic, hapticNotify } from "../lib/telegram";
import { setThemeChoice, useThemeChoice, type ThemeChoice } from "../lib/theme";
import { Chev, Notice, PageTitle } from "./common";
import { ta } from "../lib/i18n-auctions";
import { MyBans } from "./BanViews";
import { ForYouSettings } from "./ForYouViews";

/**
 * The menu behind the three-line button, after the Peace Ride apps' "colour tiles" menu: who you
 * are at the top, then what the part you're in has beyond its bottom bar, then your other places
 * (your shops, the Yene Store admin), then Settings.
 */
export type MenuArea = "buyer" | "owner" | "admin" | "home" | "market";

const maskPhone = (p: string) => `${p.slice(0, 4)} ${p.slice(4, 5)}•• ••• ${p.slice(-2)}`;

/** One row: a coloured tile with a white icon, the words, and an arrow. */
function Row({
  icon,
  colour,
  label,
  value,
  onClick,
}: {
  icon: string;
  colour: string;
  label: string;
  value?: string | number;
  onClick?: () => void;
}) {
  return (
    <button
      className="it"
      disabled={!onClick}
      onClick={() => {
        haptic();
        onClick?.();
      }}
    >
      <div className="tile" style={{ background: colour }}>
        <Icon name={icon} size={18} />
      </div>
      <span>{label}</span>
      {value !== undefined && value !== "" && <em>{value}</em>}
      {onClick && <Chev />}
    </button>
  );
}

function ShopPicture({ name, logoUrl, colour }: { name: string; logoUrl: string | null; colour: string }) {
  return logoUrl ? (
    <img className="tile av pic" src={logoUrl} alt="" style={{ objectFit: "cover" }} />
  ) : (
    <div className="tile av" style={{ background: colour }}>
      {initials(name)}
    </div>
  );
}

export function MenuView({
  me,
  area,
  code,
  nav,
  showMarket = false,
}: {
  me: Me;
  area: MenuArea;
  code?: string;
  nav: Nav;
  /** A "Yene Store" row to the marketplace (not inside shops whose plan hides other shops). */
  showMarket?: boolean;
}) {
  const w = t();
  const off = useOffFeatures();
  const go = (r: Route) => nav.backTo(r);
  const sellOne = !off.has("sell_one");
  // Counted only where the row shows; without an answer there is simply no number.
  const asks = showMarket || area === "market";
  const unread = useLoad(
    () => (asks ? api<{ unread: number }>("/questions/unread") : Promise.resolve({ unread: 0 })),
    [asks],
  ).data?.unread;
  const mine = me.shops.filter((s) => s.status !== "closed");
  // Your other places: shops you run (not the one open now) and the Yene Store admin.
  const others = mine.filter((s) => !(area === "owner" && s.code === code));
  const showAdmin = me.isAdmin && area !== "admin";
  // The shop open now (owner part): still being set up, it has a checklist and no buyer page yet.
  const here = area === "owner" ? me.shops.find((s) => s.code === code) : undefined;
  const live = here ? buyersCanSee(here.status) : false;

  return (
    <div className="app menu">
      <header className="me-head">
        <div className="me-pic">{initials(me.firstName)}</div>
        <h1>{me.firstName}</h1>
        <p>{me.phone ? maskPhone(me.phone) : w.noPhoneYet}</p>
      </header>

      {/* Only what the bottom bar and the page don't already have, so nothing shows twice.
          Sections with a title between cards, as iPhone Settings (ios18-a.png, 27 Dec). */}
      {area === "buyer" && code && (
        <div className="g">
          <Row
            icon="shop"
            colour="#2a78c0"
            label={w.aboutShop}
            onClick={() => nav.go({ name: "shopAbout", code })}
          />
        </div>
      )}
      {area === "owner" && code && here && (
        <>
          {live && (
            <>
              <div className="gl">{w.secMyShop}</div>
              <div className="g">
                <Row
                  icon="bag"
                  colour="#34c759"
                  label={w.viewShop}
                  onClick={() => nav.go({ name: "shop", code })}
                />
                <Row
                  icon="share"
                  colour="#ff2d55"
                  label={w.shareKit}
                  onClick={() => nav.go({ name: "manageShare", code })}
                />
                <Row
                  icon="star"
                  colour="#ff9500"
                  label={w.reviewsWord}
                  onClick={() => nav.go({ name: "manageReviews", code })}
                />
              </div>
            </>
          )}
          <div className="gl">{w.secMoney}</div>
          <div className="g">
            <Row
              icon="cash"
              colour="#ff9500"
              label={w.planAndPayments}
              onClick={() => nav.go({ name: "manageBilling", code })}
            />
            {/* Ads (ads.png, A3/A4): for open shops; the team can look, only the owner pays. */}
            {live && here.role !== "staff" && (
              <Row
                icon="megaphone"
                colour="#2a78c0"
                label={w.myAds}
                onClick={() => nav.go({ name: "manageAds", code })}
              />
            )}
          </div>
        </>
      )}
      {(showMarket || area === "market") && (
        <>
          <div className="gl">{w.yeneStore}</div>
          <div className="g">
            {showMarket && (
              <Row icon="globe" colour="#2a78c0" label={w.explore} onClick={() => go({ name: "market" })} />
            )}
            {!off.has("saved") && (
              <Row icon="heart" colour="#ff2d55" label={tb().saved} onClick={() => go({ name: "saved" })} />
            )}
            {/* Item alerts (alerts.png, I3): a buyer's saved searches, wherever Yene Store shows. */}
            <Row icon="bell" colour="#ff9500" label={w.alertsTitle} onClick={() => go({ name: "alerts" })} />
            {!off.has("deals") && (
              <Row
                icon="clock"
                colour="var(--dealtile)"
                label={tds().deals}
                onClick={() => go({ name: "marketDeals" })}
              />
            )}
            {!off.has("wholesale") && (
              <Row
                icon="box"
                colour="#34c759"
                label={tds().wholesale}
                onClick={() => go({ name: "marketWholesale" })}
              />
            )}
            {/* Kept when switched off: what shops owe stays owed. */}
            <Row
              icon="cash"
              colour="#34c759"
              label={tds().myEarnings}
              onClick={() => go({ name: "myEarnings" })}
            />
            {/* Follow shops (follow.png, F3): the shops this buyer follows. */}
            <Row
              icon="star"
              colour="#ff2d55"
              label={w.followingWord}
              onClick={() => go({ name: "following" })}
            />
            {/* Auctions (picture 7e): what they lead and what they won. */}
            <Row
              icon="gavel"
              colour="#af52de"
              label={ta().myBids}
              onClick={() => nav.go({ name: "myBids" })}
            />
            <Row
              icon="chat"
              colour="#5856d6"
              label={ts().myQuestions}
              value={unread ? String(unread) : undefined}
              onClick={() => go({ name: "marketQuestions" })}
            />
          </div>
        </>
      )}

      {area === "admin" && (
        <>
          {/* Shops first (owner, 27 Dec: "I don't see shops in the menu"); the same as the tab. */}
          <div className="gl">{w.shopsTab}</div>
          <div className="g">
            <Row icon="shop" colour="#2a78c0" label={w.shopsTab} onClick={() => go({ name: "adminShops" })} />
            {me.platformRole !== "support" && (
              <Row
                icon="doc"
                colour="#ff9500"
                label={w.shopRequests}
                onClick={() => go({ name: "adminRequests" })}
              />
            )}
            {(me.platformRole === "super_admin" || me.platformRole === "reviewer") && (
              <Row
                icon="check"
                colour="#2A78C0"
                label={w.badgeRequests}
                onClick={() => nav.go({ name: "adminVerifyList" })}
              />
            )}
          </div>
          <div className="gl">{w.ordersAndBuyers}</div>
          <div className="g">
            <Row
              icon="list"
              colour="#34c759"
              label={w.allOrders}
              onClick={() => nav.go({ name: "adminOrders" })}
            />
            <Row
              icon="people"
              colour="#5856d6"
              label={w.buyers}
              onClick={() => nav.go({ name: "adminBuyers" })}
            />
            <Row
              icon="flag"
              colour="#ff3b30"
              label={w.buyerReports}
              onClick={() => nav.go({ name: "adminBuyerReports" })}
            />
            <Row
              icon="gavel"
              colour="#af52de"
              label={ta().auctions}
              onClick={() => nav.go({ name: "adminAuctions" })}
            />
            <Row
              icon="block"
              colour="#8e8e93"
              label={ta().bans}
              onClick={() => nav.go({ name: "adminBans" })}
            />
            <Row
              icon="alert"
              colour="#ff9500"
              label={ts().orderProblems}
              onClick={() => nav.go({ name: "adminProblems" })}
            />
            <Row
              icon="tag"
              colour="#2a78c0"
              label={ts().toCheck}
              onClick={() => nav.go({ name: "adminThings" })}
            />
          </div>
          <div className="gl">{w.secMoney}</div>
          <div className="g">
            {(me.platformRole === "super_admin" || me.platformRole === "reviewer") && (
              <Row
                icon="cash"
                colour="#ff9500"
                label={w.paymentsWord}
                onClick={() => nav.go({ name: "adminPayments" })}
              />
            )}
            {(me.platformRole === "super_admin" || me.platformRole === "reviewer") && (
              <Row
                icon="megaphone"
                colour="#2a78c0"
                label={w.adsWord}
                onClick={() => nav.go({ name: "adminAds" })}
              />
            )}
            <Row
              icon="clock"
              colour="var(--dealtile)"
              label={tds().dealsDay}
              onClick={() => nav.go({ name: "adminDeals" })}
            />
            <Row
              icon="share"
              colour="#34c759"
              label={tds().shareEarn}
              onClick={() => nav.go({ name: "adminEarn" })}
            />
            <Row
              icon="chart"
              colour="#007aff"
              label={w.reportsAndExcel}
              onClick={() => nav.go({ name: "adminReports" })}
            />
            <Row
              icon="search"
              colour="#5856d6"
              label={tw().searches}
              onClick={() => nav.go({ name: "adminSearches" })}
            />
          </div>
          {me.platformRole === "super_admin" && (
            <>
              <div className="gl">{w.secPlatform}</div>
              <div className="g">
                <Row
                  icon="people"
                  colour="#8e8e93"
                  label={w.staff}
                  onClick={() => nav.go({ name: "adminStaff" })}
                />
                <Row
                  icon="list"
                  colour="#34c759"
                  label={w.switches}
                  onClick={() => nav.go({ name: "adminSwitches" })}
                />
                <Row
                  icon="box"
                  colour="#ff9500"
                  label={w.shopKinds}
                  onClick={() => nav.go({ name: "adminKinds" })}
                />
                <Row
                  icon="cash"
                  colour="#ffcc00"
                  label={w.paywall}
                  onClick={() => nav.go({ name: "adminBilling" })}
                />
                <Row
                  icon="check"
                  colour="#2A78C0"
                  label={w.verifiedBadge}
                  onClick={() => nav.go({ name: "adminVerifyRules" })}
                />
                <Row
                  icon="brush"
                  colour="#8e8e93"
                  label={w.platformSettings}
                  onClick={() => nav.go({ name: "adminSettings" })}
                />
              </div>
            </>
          )}
          <div className="gl">{w.secMessagesRecords}</div>
          <div className="g">
            {me.platformRole === "super_admin" && (
              <>
                <Row
                  icon="chat"
                  colour="#32ade6"
                  label={w.messageShops}
                  onClick={() => nav.go({ name: "adminMessages" })}
                />
                <Row
                  icon="doc"
                  colour="#5856d6"
                  label={w.record}
                  onClick={() => nav.go({ name: "adminRecord" })}
                />
              </>
            )}
            <Row
              icon="alert"
              colour="#ff3b30"
              label={w.stuckRow}
              onClick={() => nav.go({ name: "adminStuck" })}
            />
          </div>
        </>
      )}

      {(others.length > 0 || showAdmin) && (
        <>
          <div className="gl">{w.yourPlaces}</div>
          <div className="g">
            {others.map((s) => (
              <button
                key={s.code}
                className="it tall"
                onClick={() => {
                  haptic();
                  go(manageHome(s));
                }}
              >
                <ShopPicture name={s.name} logoUrl={s.logoUrl} colour={s.accentColor} />
                <span>
                  {s.name}
                  <small className="sub">{w.roleWord[s.role] ?? s.role}</small>
                </span>
                <Chev />
              </button>
            ))}
            {showAdmin && (
              <Row
                icon="people"
                colour="#636366"
                label={w.yeneStoreAdmin}
                onClick={() => go({ name: "adminHome" })}
              />
            )}
          </div>
        </>
      )}

      <div className="g">
        {sellOne && area !== "admin" && area !== "owner" ? (
          <Row icon="tag" colour="#ff9500" label={ts().sell} onClick={() => nav.go({ name: "marketSell" })} />
        ) : mine.length === 0 ? (
          <Row
            icon="shop"
            colour="#2a78c0"
            label={w.sellOnYeneStore}
            onClick={() => nav.go({ name: "apply" })}
          />
        ) : null}
        {/* Yene Store's own link, for everyone, from every part of the app. */}
        {me.homeLink && (
          <Row
            icon="share"
            colour="#007aff"
            label={w.shareYeneStore}
            onClick={() => void shareCard({ kind: "market" }, me.homeLink, w.shareYeneStoreSay)}
          />
        )}
        <Row icon="help" colour="#34c759" label={w.help} onClick={() => nav.go({ name: "help" })} />
        <Row
          icon="sliders"
          colour="#8e8e93"
          label={w.settings}
          onClick={() => nav.go({ name: "settings" })}
        />
      </div>
    </div>
  );
}

/** Settings, grouped like the Peace Ride apps' Settings page. */
export function SettingsView({ me, setMe, nav }: { me: Me; setMe: (m: Me) => void; nav: Nav }) {
  const w = t();
  const [asking, setAsking] = useState(false);
  const [askingRemove, setAskingRemove] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [askingDelete, setAskingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteAccount = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await api("/me", { method: "DELETE", body: { confirm: "delete" } });
      hapticNotify("success");
      setMe({
        ...me,
        firstName: "",
        phone: null,
        savedAddress: null,
        language: null,
        canMessage: false,
        shops: [],
      });
      nav.replace({ name: "deleted" });
    } catch (err) {
      hapticNotify("error");
      setDeleteError(err instanceof Error ? err.message : w.tryAgain);
      setAskingDelete(false);
    } finally {
      setDeleting(false);
    }
  };
  const lang = LANGUAGES.find((l) => l.id === language());
  const theme = useThemeChoice();
  const removeAddress = async () => {
    setRemoving(true);
    setRemoveError(null);
    try {
      await api("/me/address", { method: "DELETE" });
      hapticNotify("success");
      setMe({ ...me, savedAddress: null });
      setAskingRemove(false);
    } catch (err) {
      hapticNotify("error");
      setRemoveError(err instanceof Error ? err.message : w.tryAgain);
    } finally {
      setRemoving(false);
    }
  };
  return (
    <div className="app">
      <PageTitle text={w.settings} />
      <ForYouSettings me={me} setMe={setMe} />
      <div className="gl">{w.app}</div>
      <div className="g">
        <Row
          icon="globe"
          colour="#007aff"
          label={w.languageWord}
          value={lang?.name}
          onClick={() => nav.go({ name: "language" })}
        />
        <Row
          icon="brush"
          colour="#5856d6"
          label={w.appearance}
          value={{ auto: w.themeAuto, light: w.themeLight, dark: w.themeDark }[theme]}
          onClick={() => nav.go({ name: "appearance" })}
        />
        {me.shops.length > 0 && (
          <Row
            icon="device"
            colour="#8e8e93"
            label={td().computers}
            onClick={() => nav.go({ name: "computers" })}
          />
        )}
      </div>
      <div className="gl">{w.telegramWord}</div>
      <div className="g">
        <Row
          icon="chat"
          colour="#34c759"
          label={w.botMessages}
          value={me.canMessage ? w.on : w.off}
          onClick={
            me.canMessage || asking
              ? undefined
              : async () => {
                  setAsking(true);
                  const ok = await askToMessage();
                  setAsking(false);
                  if (ok) {
                    hapticNotify("success");
                    setMe({ ...me, canMessage: true });
                  } else hapticNotify("error");
                }
          }
        />
        <Row
          icon="phone"
          colour="#5856d6"
          label={w.phone}
          value={me.phone ? maskPhone(me.phone) : w.notShared}
        />
      </div>
      {me.savedAddress && (
        <>
          <div className="gl">{w.savedAddress}</div>
          <div className="g">
            <div className="it tall">
              <div className="tile" style={{ background: "#2a78c0" }}>
                <Icon name="pin" size={18} />
              </div>
              <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{me.savedAddress}</span>
            </div>
          </div>
          {removeError && <Notice text={removeError} error />}
          <p className="lead">
            {askingRemove ? (
              <>
                {w.removeSavedAddress}{" "}
                <button
                  className="linkb"
                  style={{ color: "var(--red)" }}
                  disabled={removing}
                  onClick={() => void removeAddress()}
                >
                  {removing ? w.loading : w.remove}
                </button>{" "}
                <button className="linkb grey" disabled={removing} onClick={() => setAskingRemove(false)}>
                  {w.cancel}
                </button>
              </>
            ) : (
              <button className="linkb grey" onClick={() => setAskingRemove(true)}>
                {w.remove}
              </button>
            )}
          </p>
        </>
      )}
      <MyBans nav={nav} />
      <p className="lead">{w.settingsFoot}</p>
      {deleteError && <Notice text={deleteError} error />}
      <div className="g">
        {askingDelete ? (
          <div className="it tall">
            <span style={{ whiteSpace: "normal" }}>
              {w.deleteAccountAsk} {tds().deleteEarnings}
              <small className="sub" style={{ marginTop: 10 }}>
                <button
                  className="linkb"
                  style={{ color: "var(--red)" }}
                  disabled={deleting}
                  onClick={() => void deleteAccount()}
                >
                  {deleting ? w.loading : w.deleteYes}
                </button>{" "}
                <button className="linkb grey" disabled={deleting} onClick={() => setAskingDelete(false)}>
                  {w.keepIt}
                </button>
              </small>
            </span>
          </div>
        ) : (
          <button className="it" onClick={() => setAskingDelete(true)}>
            <div className="tile" style={{ background: "#ff3b30" }}>
              <Icon name="trash" size={18} />
            </div>
            <span style={{ color: "var(--red)" }}>{w.deleteAccount}</span>
          </button>
        )}
      </div>
    </div>
  );
}

/** ☰ → Settings → Appearance: Automatic (follows Telegram), Light or Dark (approved design D5). */
export function AppearanceView() {
  const w = t();
  const choice = useThemeChoice();
  const options: { id: ThemeChoice; label: string }[] = [
    { id: "auto", label: w.themeAuto },
    { id: "light", label: w.themeLight },
    { id: "dark", label: w.themeDark },
  ];
  return (
    <div className="app">
      <PageTitle text={w.appearance} />
      <div className="g">
        {options.map((o) => (
          <button
            key={o.id}
            className="it"
            aria-pressed={choice === o.id}
            onClick={() => {
              haptic();
              setThemeChoice(o.id);
            }}
          >
            <span>{o.label}</span>
            {choice === o.id ? (
              <span className="ck">
                <Icon name="check" size={18} stroke={2.4} />
              </span>
            ) : (
              <i style={{ width: 18 }} />
            )}
          </button>
        ))}
      </div>
      <p className="foot">{w.themeAutoNote}</p>
    </div>
  );
}

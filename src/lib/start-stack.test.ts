import { describe, expect, it } from "vitest";
import type { Me } from "./api";
import { stackFor } from "./start-stack";

const shop = (over: Partial<Me["shops"][number]> = {}) =>
  ({
    code: "bole",
    name: "Bole",
    status: "open",
    role: "owner",
    accentColor: "#2A78C0",
    logoUrl: null,
    ...over,
  }) as Me["shops"][number];
const me = (over: Partial<Me> = {}) =>
  ({
    id: 1,
    firstName: "A",
    language: "en",
    phone: null,
    canMessage: true,
    shops: [],
    isAdmin: false,
    ...over,
  }) as Me;

const names = (rs: Array<{ name: string }>) => rs.map((r) => r.name);

describe("stackFor: a deep link gets its hub underneath, so Back leads somewhere", () => {
  it("a shared product opens over its shop", () => {
    const s = stackFor({ kind: "product", code: "bole", productId: "p1" }, me());
    expect(s).toEqual([
      { name: "shop", code: "bole" },
      { name: "product", code: "bole", id: "p1" },
    ]);
  });

  it("deals, earnings and the pages messages about them open", () => {
    expect(names(stackFor({ kind: "deals" }, me()))).toEqual(["market", "marketDeals"]);
    expect(names(stackFor({ kind: "earnings" }, me()))).toEqual(["market", "myEarnings"]);
    const owner = me({ shops: [shop()] });
    expect(names(stackFor({ kind: "manage", code: "bole", page: "deals" }, owner)).at(-1)).toBe(
      "manageDeals",
    );
    expect(names(stackFor({ kind: "manage", code: "bole", page: "earn" }, owner)).at(-1)).toBe("manageEarn");
    // Staff of the shop have no such pages.
    const staff = me({ shops: [shop({ role: "staff" })] });
    expect(names(stackFor({ kind: "manage", code: "bole", page: "earn" }, staff))).not.toContain(
      "manageEarn",
    );
    expect(
      names(stackFor({ kind: "admin", dealId: 4 }, me({ isAdmin: true, platformRole: "reviewer" }))).at(-1),
    ).toBe("adminDeal");
  });

  it("a buyer's order opens over its shop", () => {
    expect(names(stackFor({ kind: "order", code: "bole", orderId: "o1" }, me()))).toEqual(["shop", "order"]);
  });

  it("the bot's Open order opens over the shop's Home", () => {
    const s = stackFor({ kind: "manage", code: "bole", orderNumber: 3 }, me({ shops: [shop()] }));
    expect(s).toEqual([
      { name: "manageHome", code: "bole" },
      { name: "manageOrder", code: "bole", number: 3 },
    ]);
  });

  it("a shop still being set up has its checklist underneath", () => {
    const s = stackFor(
      { kind: "manage", code: "bole", page: "billing" },
      me({ shops: [shop({ status: "setup" })] }),
    );
    expect(names(s)).toEqual(["manageSetup", "manageBilling"]);
  });

  it("the team link opens Team for the owner only", () => {
    const owner = stackFor({ kind: "manage", code: "bole", page: "team" }, me({ shops: [shop()] }));
    expect(names(owner)).toEqual(["manageHome", "manageTeam"]);
    const manager = stackFor(
      { kind: "manage", code: "bole", page: "team" },
      me({ shops: [shop({ role: "manager" })] }),
    );
    expect(names(manager)).toEqual(["manageHome"]);
  });

  it("the badge link opens Verified badge for owners and managers, not staff", () => {
    const owner = stackFor({ kind: "manage", code: "bole", page: "verify" }, me({ shops: [shop()] }));
    expect(names(owner)).toEqual(["manageHome", "manageVerify"]);
    const staff = stackFor(
      { kind: "manage", code: "bole", page: "verify" },
      me({ shops: [shop({ role: "staff" })] }),
    );
    expect(names(staff)).toEqual(["manageHome"]);
  });

  it("the summary's buttons open the day, the money and the messages, each for who may see it", () => {
    const open = (page: "day" | "money" | "messages" | "requests", role: string) =>
      names(stackFor({ kind: "manage", code: "bole", page }, me({ shops: [shop({ role })] })));
    expect(open("day", "staff")).toEqual(["manageHome", "manageDay"]);
    expect(open("money", "manager")).toEqual(["manageHome", "manageMoney"]);
    expect(open("money", "staff")).toEqual(["manageHome"]);
    expect(open("messages", "owner")).toEqual(["manageHome", "manageMessages"]);
    expect(open("messages", "manager")).toEqual(["manageHome"]);
    expect(open("requests", "staff")).toEqual(["manage"]);
  });

  it("an order link for a shop that isn't theirs falls back to one page", () => {
    expect(
      names(stackFor({ kind: "manage", code: "other", orderNumber: 3 }, me({ shops: [shop()] }))),
    ).toEqual(["manageHome"]);
  });

  it("a thing, the person's own things and a question open over the marketplace", () => {
    expect(names(stackFor({ kind: "thing", thingId: "Ab3dE9" }, me()))).toEqual(["market", "marketThing"]);
    expect(names(stackFor({ kind: "sell" }, me()))).toEqual(["market", "marketSell"]);
    expect(names(stackFor({ kind: "question", questionId: 12 }, me()))).toEqual([
      "market",
      "marketQuestions",
      "marketQuestion",
    ]);
  });
  it("things to check and order problems open for the team only", () => {
    const admin = me({ isAdmin: true });
    expect(names(stackFor({ kind: "admin", thingId: 7 }, admin))).toEqual(["adminHome", "adminThing"]);
    expect(names(stackFor({ kind: "admin", problemId: 7 }, admin))).toEqual(["adminHome", "adminProblem"]);
    expect(names(stackFor({ kind: "admin", thingId: 7 }, me()))).toEqual(["message"]);
  });
  it("admin request and payment links open over the admin home", () => {
    const admin = me({ isAdmin: true });
    expect(names(stackFor({ kind: "admin", requestId: 7 }, admin))).toEqual(["adminHome", "adminRequest"]);
    expect(names(stackFor({ kind: "admin", returnId: 7 }, admin))).toEqual(["adminHome", "adminReturn"]);
    expect(names(stackFor({ kind: "deposit" }, admin))).toEqual(["market", "myDeposit"]);
    expect(names(stackFor({ kind: "admin", paymentId: 7 }, admin))).toEqual(["adminHome", "adminPayment"]);
    expect(names(stackFor({ kind: "admin", requestId: 7 }, me()))).toEqual(["message"]);
  });

  it("alert links open over the marketplace", () => {
    expect(names(stackFor({ kind: "alerts" }, me()))).toEqual(["market", "alerts"]);
    expect(stackFor({ kind: "search", q: "white shoes" }, me())).toEqual([
      { name: "market" },
      { name: "marketSearch", look: "q=white+shoes" },
    ]);
    expect(names(stackFor({ kind: "alerts", alertId: 4 }, me()))).toEqual(["market", "alerts", "alert"]);
  });

  it("plain entries stay one page", () => {
    expect(names(stackFor({ kind: "shop", code: "bole" }, me()))).toEqual(["shop"]);
    expect(names(stackFor({ kind: "home" }, me()))).toEqual(["market"]);
    expect(names(stackFor({ kind: "apply" }, me()))).toEqual(["apply"]);
  });

  it("the bot's Check them opens the list of posts, for those who add items", () => {
    const entry = { kind: "manage", code: "bole", page: "posts" } as const;
    expect(names(stackFor(entry, me({ shops: [shop()] })))).toEqual(["manageHome", "manageFromPosts"]);
    expect(names(stackFor(entry, me({ shops: [shop({ role: "staff" })] })))).toEqual(["manageHome"]);
  });
});

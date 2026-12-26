import { beforeEach, describe, expect, it, vi } from "vitest";

const tg = vi.hoisted(() => ({
  can: false,
  box: "done" as "done" | "failed" | "never" | "later",
  answer: [] as Array<(r: "done" | "failed") => void>,
  opened: [] as string[],
}));
const server = vi.hoisted(() => ({ fail: false, bodies: [] as unknown[] }));

vi.mock("./telegram", () => ({
  canShareMessage: () => tg.can,
  shareMessageBox: () =>
    tg.box === "never"
      ? new Promise(() => {})
      : tg.box === "later"
        ? new Promise((r) => tg.answer.push(r))
        : Promise.resolve(tg.box),
  openTelegram: (url: string) => tg.opened.push(url),
}));
vi.mock("./api", () => ({
  api: async (_path: string, init: { body: unknown }) => {
    server.bodies.push(init.body);
    if (server.fail) throw new Error("503");
    return { id: "prep1" };
  },
}));

const { shareCard, SHARE_RELEASE_MS } = await import("./share");
const LINK = "https://t.me/yenestorebot?startapp=bole-mobile";

beforeEach(() => {
  Object.assign(tg, { can: false, box: "done", opened: [], answer: [] });
  Object.assign(server, { fail: false, bodies: [] });
});

describe("shareCard", () => {
  it("sends the card when Telegram can, and no plain link", async () => {
    tg.can = true;
    await shareCard({ kind: "shop", code: "bole-mobile" }, LINK, "Peace phone");
    expect(server.bodies).toEqual([{ kind: "shop", code: "bole-mobile" }]);
    expect(tg.opened).toEqual([]);
  });

  it("falls back to the plain link: old Telegram, no card from the server, or the box failed", async () => {
    await shareCard({ kind: "market" }, LINK, "Yene Store");
    expect(server.bodies).toEqual([]);
    tg.can = true;
    server.fail = true;
    await shareCard({ kind: "market" }, LINK, "Yene Store");
    server.fail = false;
    tg.box = "failed";
    await shareCard({ kind: "market" }, LINK, "Yene Store");
    expect(tg.opened).toHaveLength(3);
    expect(tg.opened[0]).toContain("https://t.me/share/url?url=");
  });

  it("a share box Telegram never answers frees Share again after a while", async () => {
    vi.useFakeTimers();
    try {
      tg.can = true;
      tg.box = "never";
      void shareCard({ kind: "market" }, LINK, "Yene Store");
      await vi.advanceTimersByTimeAsync(10);
      await shareCard({ kind: "market" }, LINK, "Yene Store");
      expect(server.bodies).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(SHARE_RELEASE_MS);
      void shareCard({ kind: "market" }, LINK, "Yene Store");
      await vi.advanceTimersByTimeAsync(10);
      expect(server.bodies).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(SHARE_RELEASE_MS); // free it for the next test
    } finally {
      vi.useRealTimers();
    }
  });

  it("a share box answered after Share was freed doesn't free a newer share", async () => {
    vi.useFakeTimers();
    try {
      tg.can = true;
      tg.box = "later";
      void shareCard({ kind: "market" }, LINK, "Yene Store");
      await vi.advanceTimersByTimeAsync(SHARE_RELEASE_MS + 10); // the first box is let go
      void shareCard({ kind: "market" }, LINK, "Yene Store"); // a newer share is being made
      await vi.advanceTimersByTimeAsync(10);
      expect(server.bodies).toHaveLength(2);
      tg.answer[0]!("done"); // the first box closes late
      await vi.advanceTimersByTimeAsync(10);
      void shareCard({ kind: "market" }, LINK, "Yene Store"); // still busy with the newer one
      await vi.advanceTimersByTimeAsync(10);
      expect(server.bodies).toHaveLength(2);
      tg.answer[1]!("done");
      await vi.advanceTimersByTimeAsync(10);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a share box that fails after Share was freed opens no second picker", async () => {
    vi.useFakeTimers();
    try {
      tg.can = true;
      tg.box = "later";
      void shareCard({ kind: "market" }, LINK, "Yene Store");
      await vi.advanceTimersByTimeAsync(SHARE_RELEASE_MS + 10);
      void shareCard({ kind: "market" }, LINK, "Yene Store"); // the newer share
      await vi.advanceTimersByTimeAsync(10);
      tg.answer[0]!("failed"); // the old box fails late
      await vi.advanceTimersByTimeAsync(10);
      expect(tg.opened).toEqual([]);
      tg.answer[1]!("done");
      await vi.advanceTimersByTimeAsync(10);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a second tap while the card is being made does nothing", async () => {
    tg.can = true;
    const first = shareCard({ kind: "market" }, LINK, "Yene Store");
    await shareCard({ kind: "market" }, LINK, "Yene Store");
    await first;
    expect(server.bodies).toHaveLength(1);
    await shareCard({ kind: "market" }, LINK, "Yene Store");
    expect(server.bodies).toHaveLength(2);
  });
});

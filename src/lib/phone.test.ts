import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as Api from "./api";
import type { Me } from "./api";

const tg = vi.hoisted(() => ({ answer: "denied" as unknown }));
const server = vi.hoisted(() => ({ phone: null as string | null, refuse: null as string | null }));

vi.mock("./telegram", () => ({ askForPhone: async () => tg.answer }));
vi.mock("./api", async (load) => {
  const real = await load<typeof Api>();
  return {
    ApiError: real.ApiError,
    api: async (path: string) => {
      if (path === "/me/phone") {
        if (server.refuse) throw new real.ApiError(409, "conflict", server.refuse);
        throw new Error("network");
      }
      return { id: 1, phone: server.phone };
    },
  };
});

const { sharePhone } = await import("./phone");
const me = { id: 1, phone: null } as unknown as Me;
const noWait = () => Promise.resolve();

beforeEach(() => {
  Object.assign(tg, { answer: "denied" });
  Object.assign(server, { phone: null, refuse: null });
});

describe("sharePhone", () => {
  it("says nothing when the person turns it down", async () => {
    expect(await sharePhone(me, noWait)).toBeNull();
  });

  it("shows the server's reason when it refuses the number", async () => {
    tg.answer = { raw: "signed" };
    server.refuse = "This number is already used by another account.";
    expect(await sharePhone(me, noWait)).toEqual({
      error: "This number is already used by another account.",
    });
  });

  it("waits for the bot's copy, and says so when it never arrives", async () => {
    tg.answer = "shared";
    expect(await sharePhone(me, noWait)).toEqual({ error: expect.stringContaining("didn't arrive") });
    server.phone = "+251911000000";
    expect(await sharePhone(me, noWait)).toMatchObject({ me: { phone: "+251911000000" } });
  });
});

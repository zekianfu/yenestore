import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, onSessionEnded, reportClientError, setToken, timeoutSignal, type ApiError } from "./api";

const ok = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Runs a call while letting the retry waits pass. */
async function settle<T>(p: Promise<T>) {
  const done = p.then(
    (v) => ({ v }),
    (e: unknown) => ({ e }),
  );
  await vi.runAllTimersAsync();
  return done;
}

describe("api retries", () => {
  it("tries a page load again after a dropped connection", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(ok({ a: 1 }));
    expect(await settle(api("/x"))).toEqual({ v: { a: 1 } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("tries again after a proxy's 502/503/504 page, at most twice more", async () => {
    fetchMock.mockImplementation(
      async () =>
        new Response("<html>Bad gateway</html>", { status: 502, headers: { "Content-Type": "text/html" } }),
    );
    const r = await settle(api("/x"));
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect((r as { e: ApiError }).e.status).toBe(502);
  });

  it("shows the server's own 503 (a switched-off feature) at once, without trying again", async () => {
    fetchMock.mockResolvedValue(ok({ error: { code: "feature_off", message: "Switched off" } }, 503));
    const r = await settle(api("/market"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((r as { e: ApiError }).e.code).toBe("feature_off");
  });

  it("never sends an order or any change twice", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const r = await settle(api("/orders", { body: { a: 1 } }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((r as { e: ApiError }).e.code).toBe("network");
    fetchMock.mockResolvedValue(ok({}, 503));
    await settle(api("/x", { method: "DELETE" }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("doesn't retry a page that timed out (it already waited 15 seconds)", async () => {
    fetchMock.mockRejectedValue(new DOMException("t", "TimeoutError"));
    const r = await settle(api("/x"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((r as { e: ApiError }).e.message).toMatch(/slow/);
  });

  it("doesn't retry a refusal like 404", async () => {
    fetchMock.mockResolvedValue(ok({ error: { code: "not_found", message: "Not found" } }, 404));
    await settle(api("/x"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("reportClientError", () => {
  it("sends each different error once and stops after 10", () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    reportClientError("crash", new Error("same"), "shop");
    reportClientError("crash", new Error("same"), "shop");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body)) as Record<
      string,
      unknown
    >;
    expect(sent).toMatchObject({ kind: "crash", message: "Error: same", page: "shop" });
    const headers = new Headers((fetchMock.mock.calls[0]?.[1] as RequestInit).headers);
    expect(headers.has("Authorization")).toBe(false);
    expect(headers.get("Content-Type")).toBe("text/plain");
    for (let i = 0; i < 20; i++) reportClientError("error", new Error(`e${i}`));
    expect(fetchMock).toHaveBeenCalledTimes(10);
  });
});

describe("timeoutSignal", () => {
  it("works on phones without AbortSignal.timeout (iOS 15, old Android WebView)", () => {
    const real = AbortSignal.timeout;
    // As on an old phone: the function is not there.
    (AbortSignal as unknown as { timeout?: unknown }).timeout = undefined;
    try {
      const s = timeoutSignal(1000);
      expect(s.aborted).toBe(false);
      vi.advanceTimersByTime(1001);
      expect(s.aborted).toBe(true);
      // The same name the app's "slow connection" message looks for.
      expect((s.reason as DOMException).name).toBe("TimeoutError");
    } finally {
      AbortSignal.timeout = real;
    }
  });

  it("uses the built-in one where it exists", () => {
    const spy = vi.spyOn(AbortSignal, "timeout");
    timeoutSignal(5000);
    expect(spy).toHaveBeenCalledWith(5000);
    spy.mockRestore();
  });
});

describe("the end of a session", () => {
  const no = () => ok({ error: { code: "unauthorized", message: "Please sign in" } }, 401);

  it("isn't read from a request that left before signing in", async () => {
    const ended = vi.fn();
    onSessionEnded(ended);
    let answer: (r: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise<Response>((r) => (answer = r)));
    const early = settle(api("/kinds"));
    setToken("t");
    answer(no());
    await early;
    expect(ended).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(no());
    await settle(api("/me"));
    expect(ended).toHaveBeenCalledTimes(1);
  });
});

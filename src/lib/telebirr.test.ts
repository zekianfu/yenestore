import { afterEach, describe, expect, it, vi } from "vitest";
import { TELEBIRR_ANDROID, TELEBIRR_IOS, copyText, telebirrStoreLink } from "./telebirr";

describe("telebirrStoreLink", () => {
  it("opens Telebirr's own store page on each phone, nothing on a computer", () => {
    expect(telebirrStoreLink("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Telegram-iOS")).toBe(
      TELEBIRR_IOS,
    );
    expect(telebirrStoreLink("Mozilla/5.0 (Linux; Android 14; CPH2591) Telegram-Android/11.0")).toBe(
      TELEBIRR_ANDROID,
    );
    expect(telebirrStoreLink("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) TelegramDesktop")).toBeNull();
    expect(TELEBIRR_ANDROID).toContain("id=cn.tydic.ethiopay");
    expect(TELEBIRR_IOS).toContain("id1553601084");
  });
});

describe("copyText", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses the clipboard, then the older way when the clipboard is refused, and says if it failed", async () => {
    const written: string[] = [];
    vi.stubGlobal("navigator", { clipboard: { writeText: async (s: string) => void written.push(s) } });
    expect(await copyText("0911 000 000")).toBe(true);
    expect(written).toEqual(["0911 000 000"]);

    const refuse = { clipboard: { writeText: async () => Promise.reject(new Error("denied")) } };
    vi.stubGlobal("navigator", refuse);
    const area = {
      value: "",
      style: {},
      setAttribute() {},
      select() {},
      setSelectionRange() {},
      remove() {},
    };
    let ok = true;
    vi.stubGlobal("document", {
      createElement: () => area,
      body: { appendChild() {} },
      execCommand: () => ok,
    });
    expect(await copyText("0911 000 000")).toBe(true);
    expect(area.value).toBe("0911 000 000");
    ok = false;
    expect(await copyText("0911 000 000")).toBe(false);
  });
});

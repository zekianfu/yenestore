import { describe, expect, it } from "vitest";
import { t } from "./i18n";
import { am } from "./i18n-am";

describe("Amharic words", () => {
  it("every English word has an Amharic one", () => {
    // The app starts in English, so t() is the full English list here.
    const en = t() as unknown as Record<string, unknown>;
    const missing = Object.keys(en).filter((k) => !(k in am));
    if (missing.length)
      console.warn(
        "MISSING",
        JSON.stringify(
          Object.fromEntries(missing.map((k) => [k, typeof en[k] === "function" ? String(en[k]) : en[k]])),
        ),
      );
    expect(missing).toEqual([]);
  });
});

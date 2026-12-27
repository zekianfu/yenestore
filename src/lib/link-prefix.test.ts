import { describe, expect, it } from "vitest";
import { linkPrefix } from "./link-prefix";

describe("linkPrefix", () => {
  it("takes the code off a short link", () => {
    expect(linkPrefix("https://yenestore.app.aletcloud.com/bole-mobile", "bole-mobile")).toBe(
      "yenestore.app.aletcloud.com/",
    );
  });
  it("takes the code off a t.me link", () => {
    expect(linkPrefix("https://t.me/yenestorebot?startapp=bole-mobile", "bole-mobile")).toBe(
      "t.me/yenestorebot?startapp=",
    );
  });
  it("shows the whole link when it doesn't end with the code", () => {
    expect(linkPrefix("https://yenestore.net/other", "bole-mobile")).toBe("yenestore.net/other");
  });
});

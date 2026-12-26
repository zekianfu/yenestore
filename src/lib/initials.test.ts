import { describe, expect, it } from "vitest";
import { initials } from "./initials";

describe("initials", () => {
  it("takes the first letter of the first two words", () => {
    expect(initials("Bole Mobile")).toBe("BM");
    expect(initials("Merkato Style Fashion House")).toBe("MS");
    expect(initials("  kidus ")).toBe("K");
  });
  it("keeps whole Ethiopic letters", () => {
    expect(initials("ሰላም ሱቅ")).toBe("ሰሱ");
  });
  it("never returns nothing", () => {
    expect(initials("   ")).toBe("?");
  });
});

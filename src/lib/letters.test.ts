import { describe, expect, it } from "vitest";
import { letters, referenceOk } from "./letters";

describe("counting letters and transaction numbers as the server does", () => {
  it("drops spaces at the ends and counts a run of spaces as one", () => {
    expect(letters("  Late  ")).toBe(4);
    expect(letters("ab    c")).toBe(4);
    expect(letters("ብዙ  ጊዜ")).toBe(5);
  });

  it("accepts the transaction numbers the server accepts", () => {
    expect(referenceOk("CL12 34AB")).toBe(true);
    expect(referenceOk("ft-2026/99")).toBe(true);
    expect(referenceOk("AB C")).toBe(false);
    expect(referenceOk("-ABCD")).toBe(false);
    expect(referenceOk("AB#1234")).toBe(false);
    expect(referenceOk("A".repeat(41))).toBe(false);
  });
});

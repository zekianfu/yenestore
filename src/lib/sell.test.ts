import { expect, it, vi } from "vitest";
vi.mock("./telegram", () => ({}));
const { daysLeft, placeFor } = await import("./sell");

const to = {
  telebirrNumber: "0911000000",
  telebirrName: "Yene",
  bankName: null,
  bankAccount: null,
  bankAccountName: null,
};

it("a free place first, then the fee, and no way when the team set none", () => {
  const pay = { methods: ["telebirr" as const], to };
  expect(placeFor({ free: 3, used: 2, feeSantim: 5000, pay })).toBe("free");
  expect(placeFor({ free: 3, used: 3, feeSantim: 5000, pay })).toBe("fee");
  expect(placeFor({ free: 3, used: 3, feeSantim: 0, pay })).toBe("full");
  // A fee nobody can pay (no account given yet) is no way either.
  expect(placeFor({ free: 3, used: 3, feeSantim: 5000, pay: { methods: [], to } })).toBe("full");
});

it("counts the days that are left, and never under 0", () => {
  const now = Date.parse("2027-01-02T10:00:00Z");
  expect(daysLeft("2027-01-03T09:00:00Z", now)).toBe(1);
  expect(daysLeft("2027-02-01T10:00:00Z", now)).toBe(30);
  expect(daysLeft("2027-01-01T10:00:00Z", now)).toBe(0);
});

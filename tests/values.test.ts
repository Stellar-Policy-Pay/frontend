import { expect, it } from "vitest";
import { amountUnits, dateLabel, formatAmount, makePolicy, shorten } from "../src/lib/values";

it("preserves Stellar's seven fractional digits and large amounts", () => {
  expect(amountUnits(".0000001")).toBe(1n);
  expect(amountUnits("100.075")).toBe(1000750000n);
  expect(amountUnits("1.00000001")).toBeNull();
  expect(amountUnits("1e3")).toBeNull();
  expect(amountUnits("-0.1")).toBeNull();
  expect(formatAmount("1234567891234.0000001")).toBe("1,234,567,891,234.0000001");
  expect(formatAmount("25.2000000")).toBe("25.20");
  expect(formatAmount("0")).toBe("0.00");
  expect(formatAmount(".5")).toBe("0.50");
});

it("translates user input to the owner API while preserving mandate text", () => {
  const value = { mandate: "Weather only", perPayment: ".5", weekly: "4", lifetime: "20", validUntil: "2099-03-05T10:30", recipients: "GBYBJXVCEQL5DYT5DNFFBUPBDE7EQLUCXZY47H75PZPK5SRYVETD73ZB" };
  expect(makePolicy(value)).toEqual({ ...value, perPayment: "0.5", validUntil: new Date(value.validUntil).toISOString(), recipients: [value.recipients] });
  expect(() => makePolicy({ ...value, mandate: " " })).toThrow("Enter a spending mandate.");
  expect(() => makePolicy({ ...value, mandate: "short" })).toThrow("Use 8 to 4,000 characters");
  expect(() => makePolicy({ ...value, weekly: "0" })).toThrow("Enter a positive weekly limit");
  expect(() => makePolicy({ ...value, weekly: "922337203685.4775808" })).toThrow("exceeds Stellar’s USDC limit");
  expect(() => makePolicy({ ...value, validUntil: "2000-01-01T01:00" })).toThrow("Choose a future expiry.");
  expect(() => makePolicy({ ...value, recipients: "invalid" })).toThrow("Enter a valid Stellar address");
  expect(() => makePolicy({ ...value, recipients: "" })).toThrow("Enter between 1 and 64 allowed recipients.");
  expect(() => makePolicy({ ...value, weekly: "21" })).toThrow("the weekly limit at or below the lifetime limit");
});

it("keeps chain identifiers recognizable and handles unavailable dates", () => {
  expect(shorten("G12345678901234567890")).toBe("G12345…67890");
  expect(shorten("G1234")).toBe("G1234");
  expect(dateLabel("invalid")).toBe("Unavailable");
  expect(dateLabel("2099-03-05T10:30:00Z")).toContain("2099");
});

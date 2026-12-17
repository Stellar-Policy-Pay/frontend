import { expect, it } from "vitest";
import { amountUnits, dateLabel, formatAmount, localDateTime, makePolicy, shorten } from "../src/lib/values";
import { CCTP_CHAINS, parseDestinationLine, resolveChain, validDestinationAddress } from "../src/lib/chains";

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
  expect(() => makePolicy({ ...value, recipients: "invalid" })).toThrow("Enter a valid Stellar G… or C… address");
  expect(() => makePolicy({ ...value, recipients: "0x3610a353F24A5f6c48Ba8e2B86b594711f77726b" }))
    .toThrow("EVM addresses cannot be policy recipients");
  expect(() => makePolicy({ ...value, recipients: "" })).toThrow("Enter between 1 and 64 allowed recipients.");
  expect(() => makePolicy({ ...value, weekly: "21" })).toThrow("the weekly limit at or below the lifetime limit");
});

it("applies the reviewer’s Unicode whitespace and code-point rules to mandates", () => {
  const value = { perPayment: "0.5", weekly: "4", lifetime: "20", validUntil: "2099-03-05T10:30",
    recipients: "GBYBJXVCEQL5DYT5DNFFBUPBDE7EQLUCXZY47H75PZPK5SRYVETD73ZB" };
  expect(() => makePolicy({ ...value, mandate: "🧭".repeat(4) })).toThrow("Use 8 to 4,000 characters");
  const eight = "🧭".repeat(8);
  expect(makePolicy({ ...value, mandate: `\u0085\u001c${eight}\u001f ` }).mandate).toBe(eight);
  expect(makePolicy({ ...value, mandate: "🧭".repeat(4000) }).mandate).toBe("🧭".repeat(4000));
  expect(() => makePolicy({ ...value, mandate: "🧭".repeat(4001) })).toThrow("Use 8 to 4,000 characters");
});

it("keeps chain identifiers recognizable and handles unavailable dates", () => {
  expect(shorten("G12345678901234567890")).toBe("G12345…67890");
  expect(shorten("G1234")).toBe("G1234");
  expect(dateLabel("invalid")).toBe("Unavailable");
  expect(dateLabel("2099-03-05T10:30:00Z")).toContain("2099");
});

it("keeps the policy editor usable when an expiry date is unavailable", () => {
  expect(localDateTime(new Date(2099, 2, 5, 10, 30, 15))).toBe("2099-03-05T10:30:15");
  expect(localDateTime(new Date("invalid"))).toBe("");
});

it("includes a daily cap when set and validates its place between the other caps", () => {
  const fields = { mandate: "Weather only", perPayment: "0.50", daily: "08.5", weekly: "20", lifetime: "100", validUntil: "2099-03-05T10:30", recipients: "GBYBJXVCEQL5DYT5DNFFBUPBDE7EQLUCXZY47H75PZPK5SRYVETD73ZB" };
  expect(makePolicy(fields)).toHaveProperty("daily", "8.5");
  expect(() => makePolicy({ ...fields, daily: "0.1" })).toThrow("per-payment limit at or below the daily limit");
  expect(() => makePolicy({ ...fields, daily: "30" })).toThrow("daily limit at or below the weekly limit");
  expect(() => makePolicy({ ...fields, daily: "0" })).toThrow("Enter a positive daily limit");
});

it("validates CCTP destination chains and recipient formats", () => {
  expect(CCTP_CHAINS).toContainEqual({ domain: 6, slug: "base-sepolia", label: "Base Sepolia", family: "evm" });
  expect(resolveChain("base")).toMatchObject({ domain: 6, slug: "base-sepolia" });
  expect(resolveChain("6")?.slug).toBe("base-sepolia");
  expect(resolveChain("solana-devnet")?.family).toBe("solana");
  expect(validDestinationAddress("evm", "0x1111111111111111111111111111111111111111")).toBe(true);
  expect(validDestinationAddress("evm", "0x1234")).toBe(false);
  expect(parseDestinationLine("base-sepolia:0x1111111111111111111111111111111111111111")).toBe("base-sepolia:0x1111111111111111111111111111111111111111");
  expect(() => parseDestinationLine("unknown:0x1111111111111111111111111111111111111111")).toThrow("Unknown CCTP chain");
  expect(() => parseDestinationLine("base-sepolia:not-an-address")).toThrow("valid Base Sepolia address");
});

it("adds chain-qualified CCTP destinations to a policy", () => {
  const fields = { mandate: "Weather only", perPayment: "1", weekly: "10", lifetime: "100", validUntil: "2099-03-05T10:30",
    recipients: "GBYBJXVCEQL5DYT5DNFFBUPBDE7EQLUCXZY47H75PZPK5SRYVETD73ZB",
    destinations: "base-sepolia:0x1111111111111111111111111111111111111111\nsolana-devnet:11111111111111111111111111111111" };
  expect(makePolicy(fields).destinations).toEqual([
    "base-sepolia:0x1111111111111111111111111111111111111111",
    "solana-devnet:11111111111111111111111111111111",
  ]);
});

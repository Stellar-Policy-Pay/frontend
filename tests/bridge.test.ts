import { expect, it } from "vitest";
import { bridgeAmount, bridgeRecipientBytes, formatCctpUnits, transactionLink, verifiedExplorerUrl } from "../src/lib/bridge";

it("keeps CCTP amount precision at six decimals without floating-point conversion", () => {
  expect(bridgeAmount(".000001")).toBe("0.000001");
  expect(bridgeAmount("36.161220")).toBe("36.161220");
  expect(() => bridgeAmount("0.0000001")).toThrow("six decimal places");
  expect(formatCctpUnits("7200015")).toBe("7.200015");
  expect(formatCctpUnits("1000010000011000")).toBe("1,000,010,000.011");
  expect(formatCctpUnits("unexpected amount")).toBe("Unavailable");
});

it("substitutes a transaction hash before an explorer query string and excludes other URL schemes", () => {
  expect(transactionLink("https://explorer.solana.com/tx/{hash}?cluster=devnet", "wallet/result")).toBe("https://explorer.solana.com/tx/wallet%2Fresult?cluster=devnet");
  expect(transactionLink("javascript:alert('{hash}')", "tx")).toBeUndefined();
  expect(transactionLink("https://example.com", "tx")).toBeUndefined();
  expect(verifiedExplorerUrl("https://user:secret@example.com/tx")).toBeUndefined();
  expect(verifiedExplorerUrl("not an explorer")).toBeUndefined();
  expect(verifiedExplorerUrl()).toBeUndefined();
});

it("binds a cross-chain withdrawal to the exact 32-byte recipient", () => {
  expect(bridgeRecipientBytes("evm", `0x${"aB".repeat(20)}`)).toBe(`0x${"00".repeat(12)}${"ab".repeat(20)}`);
  expect(bridgeRecipientBytes("aptos", "0xAb")).toBe(`0x${"00".repeat(31)}ab`);
  expect(bridgeRecipientBytes("solana", `${"1".repeat(31)}2`)).toBe(`0x${"00".repeat(31)}01`);
  expect(() => bridgeRecipientBytes("solana", "O0Il")).toThrow("Solana USDC token account");
  expect(() => bridgeRecipientBytes("solana", "")).toThrow("Solana USDC token account");
  expect(() => bridgeRecipientBytes("solana", "2")).toThrow("Solana USDC token account");
  expect(() => bridgeRecipientBytes("evm", "0xAb")).toThrow("valid address");
  expect(() => bridgeRecipientBytes("sui", "0x0")).toThrow("valid address");
});

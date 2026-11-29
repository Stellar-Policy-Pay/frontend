import { describe, expect, it } from "vitest";
import { evidence, stellarContract, stellarOperations, stellarTransaction } from "../src/lib/testnet-evidence";

describe("Testnet payment evidence", () => {
  it("links the same full payout hash to Testnet Explorer and Horizon", () => {
    expect(evidence.payout).toMatch(/^[0-9a-f]{64}$/);
    expect(new URL(stellarTransaction(evidence.payout)).pathname).toBe("/explorer/testnet/tx/" + evidence.payout);
    expect(new URL(stellarOperations(evidence.payout))).toMatchObject({
      hostname: "horizon-testnet.stellar.org",
      pathname: "/transactions/" + evidence.payout + "/operations",
    });
  });

  it("links the funding operation and the paying Soroban vault separately", () => {
    expect(evidence.funding).not.toBe(evidence.payout);
    expect(new URL(stellarOperations(evidence.funding)).pathname).toBe("/transactions/" + evidence.funding + "/operations");
    expect(evidence.vault).toMatch(/^C[A-Z2-7]{55}$/);
    expect(new URL(stellarContract(evidence.vault)).pathname).toBe("/explorer/testnet/contract/" + evidence.vault);
  });
});

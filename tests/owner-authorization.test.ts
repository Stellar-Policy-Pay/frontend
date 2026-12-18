import { Address, Contract, Operation, hash, xdr } from "@stellar/stellar-sdk";
import { expect, it } from "vitest";
import { CCTP_EVM_CHAINS } from "../src/lib/chains";
import { validatePasskeyOperation } from "../src/lib/owner-authorization";

import { addressVal, agentVault, authorizationFor, contractOwner, deployedContract, executor, fundingOperation, i128, preparedOperation, usdc, workspaceConfig } from "./fixtures/owner-transaction";

const fund = { type: "fund" as const, amount: "0.25", vaultId: agentVault };
const vault = new Contract(agentVault);
const policy = {
  mandate: "Only pay for forecast data.", perPayment: "5", daily: "10", weekly: "25", lifetime: "100",
  validUntil: "2099-01-01T00:00:00.000Z", recipients: [executor],
};
const policyArguments = {
  daily_budget: i128(100_000_000n),
  mandate_hash: xdr.ScVal.scvBytes(hash(Buffer.from("Only pay for forecast data."))),
  per_payment_limit: i128(50_000_000n),
  recipients: xdr.ScVal.scvVec([addressVal(executor)]),
  total_budget: i128(1_000_000_000n),
  valid_until: xdr.ScVal.scvU64(4_070_908_800n),
  weekly_budget: i128(250_000_000n),
};
const encodedPolicy = xdr.ScVal.scvMap(Object.entries(policyArguments).map(([name, val]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(name), val })));
const destination = "0x00000000000000000000000000000000000000aa";
const destinationBytes = Buffer.alloc(32);
destinationBytes[31] = 0xaa;
const encodedDestinations = xdr.ScVal.scvVec([xdr.ScVal.scvMap([
  new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("domain"), val: xdr.ScVal.scvU32(6) }),
  new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("recipient"), val: xdr.ScVal.scvBytes(destinationBytes) }),
])]);
const allEvmDestinations = xdr.ScVal.scvVec(CCTP_EVM_CHAINS.map((chain) => xdr.ScVal.scvMap([
  new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("domain"), val: xdr.ScVal.scvU32(chain.domain) }),
  new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("recipient"), val: xdr.ScVal.scvBytes(destinationBytes) }),
])));

it("validates legacy and address-bound C-account authorizations for the exact USDC funding intent", () => {
  for (const upgraded of [false, true]) {
    const prepared = preparedOperation(fundingOperation(), { upgraded });
    expect(validatePasskeyOperation(prepared, contractOwner, workspaceConfig, fund))
      .toMatchObject({ entry: prepared.authEntry, expiration: 100, contextRuleIds: [0] });
  }
});

it("rejects mismatched or incomplete challenges before a passkey prompt", () => {
  const operation = fundingOperation();
  const prepared = preparedOperation(operation);
  const modified = [
    preparedOperation(operation, { signer: agentVault }),
    preparedOperation(fundingOperation(5_000_000n)),
    preparedOperation(fundingOperation(2_500_000n, contractOwner)),
    preparedOperation(operation, { fn: authorizationFor(vault.call("withdraw", i128(2_500_000n))) }),
    preparedOperation(operation, { expiry: 0 }),
    preparedOperation(operation, { envelopeEntries: 2 }),
    { ...prepared, xdr: "wrong-envelope" },
    { ...prepared, authEntry: "wrong-xdr" },
  ];
  for (const candidate of modified) expect(() => validatePasskeyOperation(candidate, contractOwner, workspaceConfig, fund))
    .toThrow("The prepared authorization does not match this action.");
  expect(() => validatePasskeyOperation({ id: prepared.id, xdr: prepared.xdr }, contractOwner, workspaceConfig, fund))
    .toThrow("This action has no passkey authorization.");
});

it("binds vault creation to the policy, owner, executor, USDC and expected constructor", () => {
  const args = [addressVal(contractOwner), addressVal(executor), addressVal(usdc), encodedPolicy, addressVal("CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP")];
  const create = Operation.createCustomContract({
    address: new Address(contractOwner), wasmHash: new Uint8Array(32).fill(3), salt: new Uint8Array(32).fill(4), constructorArgs: args,
  });
  const constructor = new Contract(deployedContract(create)).call("__constructor", ...args);
  const nested = preparedOperation(create, { subInvocations: [
    new xdr.SorobanAuthorizedInvocation({ function: authorizationFor(constructor), subInvocations: [] }),
  ] });
  expect(validatePasskeyOperation(preparedOperation(create), contractOwner, workspaceConfig, { type: "setup", policy }).contextRuleIds).toEqual([0]);
  expect(validatePasskeyOperation(nested, contractOwner, workspaceConfig, { type: "setup", policy }).contextRuleIds).toEqual([0, 0]);
  expect(() => validatePasskeyOperation(nested, contractOwner, workspaceConfig, {
    type: "setup", policy: { ...policy, daily: "11" },
  })).toThrow("The prepared authorization does not match this action.");
});

it("binds V3 vault creation and configuration to the encoded CCTP destination allowlist", () => {
  const v3Policy = { ...policy, destinations: [`base-sepolia:${destination}`] };
  const args = [addressVal(contractOwner), addressVal(executor), addressVal(usdc), encodedPolicy,
    addressVal("CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP"), encodedDestinations];
  const create = Operation.createCustomContract({
    address: new Address(contractOwner), wasmHash: new Uint8Array(32).fill(3), salt: new Uint8Array(32).fill(4), constructorArgs: args,
  });
  const prepared = preparedOperation(create);
  expect(validatePasskeyOperation(prepared, contractOwner, workspaceConfig, { type: "setup", policy: v3Policy }).contextRuleIds).toEqual([0]);
  expect(() => validatePasskeyOperation(prepared, contractOwner, workspaceConfig, { type: "setup", policy }))
    .toThrow("does not match");
  expect(() => validatePasskeyOperation(prepared, contractOwner, workspaceConfig, {
    type: "setup", policy: { ...v3Policy, destinations: ["base-sepolia:0x00000000000000000000000000000000000000bb"] },
  })).toThrow("does not match");

  const configure = preparedOperation(vault.call("configure_v3", xdr.ScVal.scvU32(2), encodedPolicy, encodedDestinations));
  expect(validatePasskeyOperation(configure, contractOwner, workspaceConfig, { type: "configure", vaultId: agentVault, ...v3Policy }))
    .toMatchObject({ contextRuleIds: [0] });
  expect(() => validatePasskeyOperation(configure, contractOwner, workspaceConfig, { type: "configure", vaultId: agentVault, ...policy }))
    .toThrow("does not match");
});

it("binds a bare EVM destination to every supported EVM CCTP domain", () => {
  const v3Policy = { ...policy, destinations: [destination] };
  const args = [addressVal(contractOwner), addressVal(executor), addressVal(usdc), encodedPolicy,
    addressVal("CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP"), allEvmDestinations];
  const create = Operation.createCustomContract({
    address: new Address(contractOwner), wasmHash: new Uint8Array(32).fill(3), salt: new Uint8Array(32).fill(4), constructorArgs: args,
  });
  expect(validatePasskeyOperation(preparedOperation(create), contractOwner, workspaceConfig, { type: "setup", policy: v3Policy }).contextRuleIds).toEqual([0]);
  const partial = xdr.ScVal.scvVec([encodedDestinations.value![0]!]);
  const wrong = Operation.createCustomContract({
    address: new Address(contractOwner), wasmHash: new Uint8Array(32).fill(3), salt: new Uint8Array(32).fill(4),
    constructorArgs: [...args.slice(0, 5), partial],
  });
  expect(() => validatePasskeyOperation(preparedOperation(wrong), contractOwner, workspaceConfig, { type: "setup", policy: v3Policy }))
    .toThrow("does not match");
});

it("requires the reviewed configuration and restricts each vault action to its own call", () => {
  const version = xdr.ScVal.scvU32(2);
  const cases = [
    [vault.call("configure", version, encodedPolicy), { type: "configure", vaultId: agentVault, ...policy }],
    [vault.call("rotate_executor", version, addressVal(executor)), { type: "rotate_executor", vaultId: agentVault, executor }],
    [vault.call("pause", version), { type: "pause", vaultId: agentVault }],
    [vault.call("revoke", version), { type: "revoke", vaultId: agentVault }],
    [vault.call("withdraw", i128(1_500_000n)), { type: "withdraw", vaultId: agentVault, amount: "0.15" }],
  ] as const;
  for (const [operation, intent] of cases) {
    expect(validatePasskeyOperation(preparedOperation(operation), contractOwner, workspaceConfig, intent).contextRuleIds).toEqual([0]);
  }
  expect(() => validatePasskeyOperation(preparedOperation(vault.call("pause", version)), contractOwner, workspaceConfig, {
    type: "revoke", vaultId: agentVault,
  })).toThrow("does not match");
});

it("requires the vault policy version reviewed in the open draft", () => {
  const reviewed = { type: "configure", vaultId: agentVault, ...policy, expectedVersion: 2 } as const;
  const prepared = preparedOperation(vault.call("configure", xdr.ScVal.scvU32(2), encodedPolicy));
  expect(validatePasskeyOperation(prepared, contractOwner, workspaceConfig, reviewed).contextRuleIds).toEqual([0]);
  expect(() => validatePasskeyOperation(prepared, contractOwner, workspaceConfig, { ...reviewed, expectedVersion: 3 })).toThrow("does not match");
});

it("binds a bridge withdrawal to its recipient, destination domain, quote and transfer ID", () => {
  const transactionId = Buffer.alloc(32, 8);
  const recipient = Buffer.alloc(32, 6);
  const argumentsOnChain = [xdr.ScVal.scvBytes(transactionId), i128(10_000_000n), xdr.ScVal.scvU32(5), xdr.ScVal.scvBytes(recipient),
    i128(200_000n), xdr.ScVal.scvU64(1_800_000_000n)];
  const prepared = preparedOperation(vault.call("bridge_withdraw", ...argumentsOnChain));
  const intent = {
    type: "bridge_withdraw", vaultId: agentVault, amount: "1", domain: 5, transferId: `0x${transactionId.toString("hex")}`,
    mintRecipient: `0x${recipient.toString("hex")}`, maxFeeUnits: "200000", validUntil: 1_800_000_000,
  } as const;
  expect(validatePasskeyOperation(prepared, contractOwner, workspaceConfig, intent).contextRuleIds).toEqual([0]);
  for (const changed of [{ domain: 6 }, { mintRecipient: "not a CCTP recipient" }, { maxFeeUnits: "200001" }, { validUntil: 1_800_000_001 }]) {
    expect(() => validatePasskeyOperation(prepared, contractOwner, workspaceConfig, { ...intent, ...changed })).toThrow("does not match");
  }
});

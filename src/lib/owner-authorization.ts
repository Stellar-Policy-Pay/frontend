import { Address, StrKey, Transaction, hash, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import type { NetworkConfig, PolicyInput, PreparedOperation, VaultAction } from "./api";
import { resolveChain } from "./chains";
import { amountUnits } from "./values";

export type BridgeAuthorization = {
  type: "bridge_withdraw"; vaultId: string; amount: string; domain: number;
  transferId: string; mintRecipient: string; maxFeeUnits: string; validUntil: number;
};

export type OwnerAuthorizationIntent = { type: "setup"; policy: PolicyInput }
  | (VaultAction & { vaultId: string })
  | BridgeAuthorization;

const tokenMessenger = "CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP";
const scAddress = (address: string) => new Address(address).toScVal();
const scAmount = (amount: string) => nativeToScVal(amountUnits(amount), { type: "i128" });
const sameXdr = (actual: { toXdr(encoding: "base64"): string } | undefined, expected: { toXdr(encoding: "base64"): string }) => actual?.toXdr("base64") === expected.toXdr("base64");
const sameArgs = (actual: readonly xdr.ScVal[], expected: readonly xdr.ScVal[]) => actual.length === expected.length && expected.every((arg, i) => sameXdr(actual[i], arg));

function policyValue(policy: PolicyInput) {
  const fields = {
    ...(policy.daily === undefined ? {} : { daily_budget: scAmount(policy.daily) }),
    mandate_hash: xdr.ScVal.scvBytes(hash(new TextEncoder().encode(policy.mandate))),
    per_payment_limit: scAmount(policy.perPayment),
    recipients: xdr.ScVal.scvVec(policy.recipients.map(scAddress)),
    total_budget: scAmount(policy.lifetime),
    valid_until: xdr.ScVal.scvU64(BigInt(Math.floor(new Date(policy.validUntil).getTime() / 1000))),
    weekly_budget: scAmount(policy.weekly),
  };
  return xdr.ScVal.scvMap(Object.entries(fields).map(([key, val]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val })));
}

function scHex32(value: string) {
  if (!/^0x[\da-f]{64}$/i.test(value)) throw new Error("Invalid bridge identifier.");
  return xdr.ScVal.scvBytes(Uint8Array.from(value.slice(2).match(/../g)!, (byte) => Number.parseInt(byte, 16)));
}

const base58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function decodeBase58(value: string, size: number) {
  if (!value || value.length > Math.ceil(size * Math.log(256) / Math.log(58))) throw new Error("Invalid base58 value.");
  let number = 0n;
  for (const letter of value) {
    const digit = base58.indexOf(letter);
    if (digit < 0) throw new Error("Invalid base58 value.");
    number = number * 58n + BigInt(digit);
  }
  const zeros = /^1*/.exec(value)![0].length;
  const hex = number === 0n ? "" : number.toString(16).padStart(Math.ceil(number.toString(16).length / 2) * 2, "0");
  const bytes = Buffer.concat([Buffer.alloc(zeros), Buffer.from(hex, "hex")]);
  if (bytes.length !== size) throw new Error("Invalid base58 length.");
  return bytes;
}

function destinationBytes(raw: string) {
  const separator = raw.indexOf(":");
  if (separator <= 0 || separator === raw.length - 1) throw new Error("Invalid destination.");
  const chain = resolveChain(raw.slice(0, separator));
  if (!chain || chain.domain === 27) throw new Error("Invalid destination chain.");
  const recipient = raw.slice(separator + 1).trim();
  if (chain.family === "solana") return { domain: chain.domain, bytes: decodeBase58(recipient, 32) };
  if (chain.family === "sui" && !/^0x[\da-f]{64}$/i.test(recipient)) throw new Error("Invalid Sui destination.");
  if (chain.family === "evm" && !/^0x[\da-f]{40}$/i.test(recipient)) throw new Error("Invalid EVM destination.");
  if ((chain.family === "aptos" || chain.family === "starknet") && !/^0x[\da-f]{1,64}$/i.test(recipient)) throw new Error("Invalid destination.");
  const hex = recipient.slice(2).toLowerCase().padStart(64, "0");
  if (!/^[0-9a-f]{64}$/.test(hex) || BigInt(`0x${hex}`) === 0n) throw new Error("Invalid destination address.");
  return { domain: chain.domain, bytes: Buffer.from(hex, "hex") };
}

function destinationsValue(destinations: string[] = []) {
  return xdr.ScVal.scvVec(destinations.map((raw) => {
    const { domain, bytes } = destinationBytes(raw);
    return xdr.ScVal.scvMap([
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("domain"), val: xdr.ScVal.scvU32(domain) }),
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("recipient"), val: xdr.ScVal.scvBytes(bytes) }),
    ]);
  }));
}

function matchesCall(call: xdr.InvokeContractArgs, intent: Exclude<OwnerAuthorizationIntent, { type: "setup" }>, owner: string, config: NetworkConfig) {
  const contract = Address.fromScAddress(call.contractAddress).toString();
  const method = call.functionName.toString();
  const args = call.args;
  if (intent.type === "fund") return contract === config.usdcContract && method === "transfer" &&
    sameArgs(args, [scAddress(owner), scAddress(intent.vaultId), scAmount(intent.amount)]);
  if (contract !== intent.vaultId) return false;
  if (intent.type === "withdraw") return sameArgs(args, [scAmount(intent.amount)]);
  if (intent.type === "bridge_withdraw") return sameArgs(args, [
    scHex32(intent.transferId), scAmount(intent.amount), xdr.ScVal.scvU32(intent.domain),
    scHex32(intent.mintRecipient), nativeToScVal(BigInt(intent.maxFeeUnits), { type: "i128" }), xdr.ScVal.scvU64(BigInt(intent.validUntil)),
  ]);
  if (intent.type === "configure") {
    if ((method !== "configure" && method !== "configure_v3") || args[0]?.type !== "scvU32" ||
        (intent.expectedVersion !== undefined && args[0].value !== intent.expectedVersion) ||
        !sameXdr(args[1], policyValue(intent))) return false;
    if (method === "configure_v3") return args.length === 3 && sameXdr(args[2], destinationsValue(intent.destinations));
    return args.length === 2 && !intent.destinations?.length;
  }
  if (method !== intent.type) return false;
  if (args[0]?.type !== "scvU32") return false;
  if (intent.type === "rotate_executor") return args.length === 2 && sameXdr(args[1], scAddress(intent.executor));
  return args.length === 1;
}

function validateSetup(
  create: xdr.CreateContractArgsV2, subInvocations: readonly xdr.SorobanAuthorizedInvocation[],
  owner: string, config: NetworkConfig, policy: PolicyInput,
) {
  const preimage = create.contractIdPreimage;
  const args = create.constructorArgs;
  if (preimage.type !== "contractIdPreimageFromAddress" || Address.fromScAddress(preimage.value.address).toString() !== owner ||
      create.executable.type !== "contractExecutableWasm" || (args.length !== 5 && args.length !== 6) || args[1]?.type !== "scvAddress" ||
      !StrKey.isValidEd25519PublicKey(Address.fromScVal(args[1]).toString()) ||
      !sameXdr(args[0], scAddress(owner)) || !sameXdr(args[2], scAddress(config.usdcContract)) ||
      !sameXdr(args[3], policyValue(policy)) || !sameXdr(args[4], scAddress(tokenMessenger)) ||
      (args.length === 6 ? !sameXdr(args[5], destinationsValue(policy.destinations)) : Boolean(policy.destinations?.length))) return false;
  if (config.executor && !sameXdr(args[1], scAddress(config.executor))) return false;
  const [constructor] = subInvocations;
  if (!constructor) return true;
  const contractId = StrKey.encodeContract(hash(xdr.HashIdPreimage.envelopeTypeContractId(new xdr.HashIdPreimageContractId({
    networkId: hash(new TextEncoder().encode(config.networkPassphrase)), contractIdPreimage: preimage,
  })).toXdr()));
  const fn = constructor.function;
  return subInvocations.length === 1 && constructor.subInvocations.length === 0 && fn.type === "sorobanAuthorizedFunctionTypeContractFn" &&
    fn.value.functionName.toString() === "__constructor" && Address.fromScAddress(fn.value.contractAddress).toString() === contractId &&
    sameArgs(fn.value.args, args);
}

export function validatePasskeyOperation(prepared: PreparedOperation, owner: string, config: NetworkConfig, intent: OwnerAuthorizationIntent) {
  if (!prepared.authEntry) throw new Error("This action has no passkey authorization.");
  const entry = prepared.authEntry;
  try {
    const authorization = xdr.SorobanAuthorizationEntry.fromXdr(entry, "base64");
    const credentials = authorization.credentials;
    if (credentials.type !== "sorobanCredentialsAddress" && credentials.type !== "sorobanCredentialsAddressV2") throw new Error();
    const { address, signature, signatureExpirationLedger: expiration } = credentials.value;
    if (!StrKey.isValidContract(owner) || Address.fromScAddress(address).toString() !== owner ||
        signature.type !== "scvVoid" || expiration <= 0) throw new Error();

    const transaction = new Transaction(prepared.xdr, config.networkPassphrase);
    const [operation] = transaction.operations;
    if (transaction.operations.length !== 1 || operation?.type !== "invokeHostFunction" || operation.source || transaction.signatures.length) throw new Error();
    const [simulated] = operation.auth ?? [];
    if (operation.auth?.length !== 1 || !simulated || simulated.credentials.type !== credentials.type ||
        simulated.credentials.value.nonce !== credentials.value.nonce ||
        Address.fromScAddress(simulated.credentials.value.address).toString() !== owner ||
        !sameXdr(simulated.rootInvocation, authorization.rootInvocation)) throw new Error();
    const { function: root, subInvocations } = authorization.rootInvocation;
    const func = operation.func;
    if (intent.type === "setup" && func.type === "hostFunctionTypeCreateContractV2") {
      if (root.type !== "sorobanAuthorizedFunctionTypeCreateContractV2HostFn" || !sameXdr(root.value, func.createContractV2) ||
          !validateSetup(func.createContractV2, subInvocations, owner, config, intent.policy)) throw new Error();
      return { entry, expiration, contextRuleIds: subInvocations.length ? [0, 0] : [0] };
    }
    if (intent.type !== "setup" && func.type === "hostFunctionTypeInvokeContract" && root.type === "sorobanAuthorizedFunctionTypeContractFn" &&
        !subInvocations.length && sameXdr(root.value, func.invokeContract) && matchesCall(func.invokeContract, intent, owner, config)) {
      return { entry, expiration, contextRuleIds: [0] };
    }
  } catch {
    // A malformed or differently scoped authorization must never reach the authenticator.
  }
  throw new Error("The prepared authorization does not match this action.");
}

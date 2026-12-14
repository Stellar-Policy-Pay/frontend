import { Account, Address, Contract, Keypair, Networks, Operation, StrKey, TransactionBuilder, hash, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import type { NetworkConfig } from "../../src/lib/api";

export const contractOwner = StrKey.encodeContract(new Uint8Array(32).fill(1));
export const agentVault = StrKey.encodeContract(new Uint8Array(32).fill(7));
export const executor = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(11)).publicKey();
export const usdc = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";
export const walletWasmHash = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";
export const workspaceConfig: NetworkConfig = {
  network: "stellar:testnet", networkPassphrase: Networks.TESTNET,
  rpcUrl: "https://soroban-testnet.stellar.org", usdcIssuer: "issuer", usdcContract: usdc, executor,
  fullOrbit: { passkeys: {
    rpId: "workspace.example.com", rpName: "Stellar Policy Pay", walletWasmHash,
    webauthnVerifierAddress: "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F", deployerAddress: executor,
  } },
};

export const addressVal = (address: string) => new Address(address).toScVal();
export const i128 = (units: bigint) => nativeToScVal(units, { type: "i128" });

export function hostFunction(operation: xdr.Operation) {
  return xdr.expectUnionVariant(operation.body, "invokeHostFunction").invokeHostFunctionOp.hostFunction;
}

export function authorizationFor(operation: xdr.Operation) {
  const func = hostFunction(operation);
  if (func.type === "hostFunctionTypeInvokeContract") return xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(func.invokeContract);
  if (func.type === "hostFunctionTypeCreateContractV2") return xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeCreateContractV2HostFn(func.createContractV2);
  throw new Error("Unexpected test invocation");
}

export function preparedOperation(operation: xdr.Operation, {
  signer = contractOwner, expiry = 100, upgraded = false, fn = authorizationFor(operation),
  subInvocations = [], envelopeEntries = 1,
}: {
  signer?: string; expiry?: number; upgraded?: boolean; fn?: xdr.SorobanAuthorizedFunction;
  subInvocations?: xdr.SorobanAuthorizedInvocation[]; envelopeEntries?: number;
} = {}) {
  const credentials = new xdr.SorobanAddressCredentials({
    address: new Address(signer).toScAddress(), nonce: 3n, signatureExpirationLedger: expiry, signature: xdr.ScVal.scvVoid(),
  });
  const entry = new xdr.SorobanAuthorizationEntry({
    credentials: upgraded ? xdr.SorobanCredentials.sorobanCredentialsAddressV2(credentials) : xdr.SorobanCredentials.sorobanCredentialsAddress(credentials),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({ function: fn, subInvocations }),
  });
  const tx = new TransactionBuilder(new Account(executor, "0"), { fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.invokeHostFunction({ func: hostFunction(operation), auth: Array.from({ length: envelopeEntries }, () => entry) }))
    .setTimeout(60).build();
  return { id: "prepared-operation", xdr: tx.toXDR(), authEntry: entry.toXdr("base64") };
}

export function fundingOperation(units = 2_500_000n, recipient = agentVault) {
  return new Contract(usdc).call("transfer", addressVal(contractOwner), addressVal(recipient), i128(units));
}

export function deployedContract(operation: xdr.Operation) {
  const func = xdr.expectUnionVariant(hostFunction(operation), "hostFunctionTypeCreateContractV2");
  return StrKey.encodeContract(hash(xdr.HashIdPreimage.envelopeTypeContractId(new xdr.HashIdPreimageContractId({
    networkId: hash(Buffer.from(Networks.TESTNET)),
    contractIdPreimage: func.createContractV2.contractIdPreimage,
  })).toXdr()));
}

export function smartAccountLedger(wasmHash = walletWasmHash) {
  const contract = new Address(contractOwner).toScAddress();
  const key = xdr.ScVal.scvLedgerKeyContractInstance();
  const durability = xdr.ContractDataDurability.persistent;
  const val = xdr.ScVal.scvContractInstance(new xdr.ScContractInstance({
    executable: xdr.ContractExecutable.contractExecutableWasm(Buffer.from(wasmHash, "hex")),
    storage: null,
  }));
  return {
    key: xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract, key, durability })),
    val: xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({ ext: xdr.ExtensionPoint.v0(), contract, key, durability, val })),
  };
}

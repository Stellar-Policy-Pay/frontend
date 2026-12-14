import { p256 } from "@noble/curves/nist.js";
import { startAuthentication } from "@simplewebauthn/browser";
import { rpc, xdr } from "@stellar/stellar-sdk";
import { Buffer } from "buffer";
import { createWebAuthnSigner, KNOWN_AUTH_DIGEST_SCHEMES, signAuthEntryWithSigners } from "smart-account-kit";
import type { NetworkConfig, OwnerSession, PreparedOperation, SignedOperation } from "./api";
import { validatePasskeyOperation, type OwnerAuthorizationIntent } from "./owner-authorization";

function webAuthnSignature(signature: string) {
  const decoded = p256.Signature.fromBytes(Buffer.from(signature, "base64"), "der");
  const s = decoded.hasHighS() ? p256.Point.CURVE().n - decoded.s : decoded.s;
  return new p256.Signature(decoded.r, s).toBytes("compact");
}

function signaturePayload(authenticatorData: string, clientDataJSON: string, signature: string) {
  const fields = {
    authenticator_data: Buffer.from(authenticatorData, "base64"),
    client_data: Buffer.from(clientDataJSON, "base64"),
    signature: webAuthnSignature(signature),
  };
  return Buffer.from(xdr.ScVal.scvMap(Object.entries(fields).map(([key, value]) => new xdr.ScMapEntry({
    key: xdr.ScVal.scvSymbol(key),
    val: xdr.ScVal.scvBytes(value),
  }))).toXdr());
}

export async function signPasskeyOwnerOperation(prepared: PreparedOperation, owner: OwnerSession, config: NetworkConfig, intent: OwnerAuthorizationIntent): Promise<SignedOperation> {
  const passkeys = config.fullOrbit?.passkeys;
  const { address, credentialId, publicKey } = owner;
  if (!passkeys || !credentialId || !/^[\w-]+$/.test(credentialId) || !publicKey || !/^04[\da-f]{128}$/i.test(publicKey)) {
    throw new Error("Sign in again with your passkey to authorize this action.");
  }
  if (window.location.hostname !== passkeys.rpId) throw new Error(`Open the workspace at ${passkeys.rpId} to use your passkey.`);
  const { entry, expiration, contextRuleIds } = validatePasskeyOperation(prepared, address, config, intent);
  const account = await new rpc.Server(config.rpcUrl, { timeout: 12_000 }).getContractData(address, xdr.ScVal.scvLedgerKeyContractInstance());
  const instance = account.val.type === "contractData" ? account.val.contractData.val : undefined;
  const executable = instance?.type === "scvContractInstance" ? instance.instance.executable : undefined;
  const wasmHash = executable?.type === "contractExecutableWasm" ? Buffer.from(executable.wasmHash.value).toString("hex") : "";
  const scheme = KNOWN_AUTH_DIGEST_SCHEMES[wasmHash];
  if (!scheme || wasmHash !== passkeys.walletWasmHash) throw new Error("The smart account code does not match this workspace.");
  const signer = createWebAuthnSigner(passkeys.webauthnVerifierAddress, Buffer.from(publicKey, "hex"), credentialId);
  const signedAuthEntry = await signAuthEntryWithSigners(entry, [{
    signer,
    async signAuthDigest(digest) {
      const challenge = Buffer.from(digest).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
      const result = await startAuthentication({ optionsJSON: {
        challenge,
        rpId: passkeys.rpId,
        userVerification: "required",
        allowCredentials: [{ id: credentialId, type: "public-key" }],
        timeout: 60_000,
      } });
      if (result.id !== credentialId) throw new Error("Choose the passkey for the signed-in smart account.");
      const { authenticatorData, clientDataJSON, signature } = result.response;
      return signaturePayload(authenticatorData, clientDataJSON, signature);
    },
  }], { networkPassphrase: config.networkPassphrase, authDigestScheme: scheme, expiration, contextRuleIds });
  return { id: prepared.id, signedAuthEntry };
}

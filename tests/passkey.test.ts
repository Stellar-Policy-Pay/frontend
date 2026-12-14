import { p256 } from "@noble/curves/nist.js";
import { rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { signInWithPasskey } from "../src/lib/passkey-session";
import { signPasskeyOwnerOperation } from "../src/lib/passkey-signing";
import { agentVault, contractOwner, fundingOperation, preparedOperation, smartAccountLedger, workspaceConfig } from "./fixtures/owner-transaction";

const browser = vi.hoisted(() => ({ browserSupportsWebAuthn: vi.fn(), startAuthentication: vi.fn(), startRegistration: vi.fn() }));
vi.mock("@simplewebauthn/browser", () => browser);

const config = workspaceConfig.fullOrbit!.passkeys!;
const secret = new Uint8Array(32).fill(12);
const session = {
  address: contractOwner, credentialId: Buffer.alloc(32, 13).toString("base64url"),
  publicKey: Buffer.from(p256.getPublicKey(secret, false)).toString("hex"),
};
const fund = { type: "fund", amount: "0.25", vaultId: agentVault } as const;
const prepared = preparedOperation(fundingOperation(), { upgraded: true });

const webAuthnResponse = { id: session.credentialId, rawId: session.credentialId, type: "public-key", response: {} };

function getAccountCode(value?: string) {
  return vi.spyOn(rpc.Server.prototype, "getContractData").mockResolvedValue(smartAccountLedger(value));
}

beforeEach(() => {
  vi.stubGlobal("window", { location: { hostname: config.rpId } });
  browser.browserSupportsWebAuthn.mockReturnValue(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Object.values(browser).forEach((mock) => mock.mockReset());
});

const ok = (data: unknown) => Response.json({ success: true, data });

it("uses the server challenges for both passkey ceremonies and returns backend account status", async () => {
  const registrationOptions = { rp: { id: config.rpId, name: config.rpName }, challenge: "server-create" };
  const authenticationOptions = { rpId: config.rpId, challenge: "server-get" };
  const fetch = vi.fn()
    .mockResolvedValueOnce(ok({ id: "register", options: registrationOptions }))
    .mockResolvedValueOnce(ok({ ...session, status: "pending" }))
    .mockResolvedValueOnce(ok({ id: "login", options: authenticationOptions }))
    .mockResolvedValueOnce(ok({ ...session, status: "ready" }));
  vi.stubGlobal("fetch", fetch);
  browser.startRegistration.mockResolvedValueOnce(webAuthnResponse);
  browser.startAuthentication.mockResolvedValueOnce(webAuthnResponse);

  await expect(signInWithPasskey("register", config)).resolves.toMatchObject({ address: contractOwner, status: "pending" });
  await expect(signInWithPasskey("login", config)).resolves.toMatchObject({ ...session, status: "ready" });
  expect(browser.startRegistration).toHaveBeenCalledWith({ optionsJSON: registrationOptions });
  expect(browser.startAuthentication).toHaveBeenCalledWith({ optionsJSON: authenticationOptions });
  expect(fetch.mock.calls.map(([path, req]) => [path, JSON.parse(req.body)]))
    .toEqual([
      ["/api/auth/passkey/options", { mode: "register" }],
      ["/api/auth/passkey/verify", { id: "register", response: webAuthnResponse }],
      ["/api/auth/passkey/options", { mode: "login" }],
      ["/api/auth/passkey/verify", { id: "login", response: webAuthnResponse }],
    ]);
});

it("stops before prompting the authenticator for unsupported browsers or inconsistent relying-party domains", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(ok({ id: "register", options: { rp: { id: "preview.example.com" } } }))
    .mockResolvedValueOnce(ok({ id: "login", options: { rpId: "preview.example.com" } }));
  vi.stubGlobal("fetch", fetch);
  browser.browserSupportsWebAuthn.mockReturnValueOnce(false);
  await expect(signInWithPasskey("register", config)).rejects.toThrow("does not support passkeys");
  vi.stubGlobal("window", { location: { hostname: "preview.example.com" } });
  await expect(signInWithPasskey("login", config)).rejects.toThrow(`Open the workspace at ${config.rpId}`);
  expect(fetch).not.toHaveBeenCalled();

  vi.stubGlobal("window", { location: { hostname: config.rpId } });
  await expect(signInWithPasskey("register", config)).rejects.toThrow("registration was prepared for a different site");
  await expect(signInWithPasskey("login", config)).rejects.toThrow("sign-in was prepared for a different site");
  expect(browser.startAuthentication).not.toHaveBeenCalled();
  expect(browser.startRegistration).not.toHaveBeenCalled();
});

it("returns only the scoped owner auth entry with a passkey payload and a low-S P-256 signature", async () => {
  const accountCode = getAccountCode();
  const low = p256.Signature.fromBytes(p256.sign(new Uint8Array(32).fill(17), secret), "compact");
  const high = new p256.Signature(low.r, p256.Point.CURVE().n - low.s);
  browser.startAuthentication.mockResolvedValue({
    ...webAuthnResponse, response: {
      authenticatorData: Buffer.alloc(37, 1).toString("base64url"),
      clientDataJSON: Buffer.from("browser assertion").toString("base64url"),
      signature: Buffer.from(high.toBytes("der")).toString("base64url"),
    },
  });

  const result = await signPasskeyOwnerOperation(prepared, session, workspaceConfig, fund);
  expect(result).toEqual({ id: prepared.id, signedAuthEntry: expect.any(String) });
  expect(accountCode).toHaveBeenCalledWith(contractOwner, xdr.ScVal.scvLedgerKeyContractInstance());
  expect(browser.startAuthentication).toHaveBeenCalledWith({ optionsJSON: {
    challenge: expect.stringMatching(/^[\w-]{43}$/), rpId: config.rpId, userVerification: "required",
    allowCredentials: [{ id: session.credentialId, type: "public-key" }], timeout: 60_000,
  } });
  if (!("signedAuthEntry" in result)) throw new Error("Expected a Soroban entry");
  const signed = xdr.SorobanAuthorizationEntry.fromXdr(result.signedAuthEntry, "base64");
  const original = xdr.SorobanAuthorizationEntry.fromXdr(prepared.authEntry, "base64");
  expect(signed.rootInvocation.toXdr("base64")).toBe(original.rootInvocation.toXdr("base64"));
  const authorization = xdr.expectUnionVariant(signed.credentials, "sorobanCredentialsAddressV2").value;
  expect(authorization.signatureExpirationLedger).toBe(100);
  const payload = xdr.expectUnionVariant(authorization.signature, "scvMap").value!;
  const rules = payload.find((item) => item.key.value === "context_rule_ids")!;
  expect(scValToNative(rules.val)).toEqual([0]);
  const signers = xdr.expectUnionVariant(payload.find((item) => item.key.value === "signers")!.val, "scvMap").value!;
  expect(signers).toHaveLength(1);
  const webAuthn = xdr.ScVal.fromXdr(xdr.expectUnionVariant(signers[0].val, "scvBytes").value.value);
  expect(Buffer.from(scValToNative(webAuthn).signature)).toEqual(Buffer.from(low.toBytes("compact")));
});

it("rejects invalid identities, code and credentials before authorizing the transaction", async () => {
  const accountCode = getAccountCode("00".repeat(32));
  await expect(signPasskeyOwnerOperation(prepared, { address: contractOwner }, workspaceConfig, fund)).rejects.toThrow("Sign in again");
  vi.stubGlobal("window", { location: { hostname: "preview.example.com" } });
  await expect(signPasskeyOwnerOperation(prepared, session, workspaceConfig, fund)).rejects.toThrow("Open the workspace");
  expect(accountCode).not.toHaveBeenCalled();

  vi.stubGlobal("window", { location: { hostname: config.rpId } });
  await expect(signPasskeyOwnerOperation(prepared, session, workspaceConfig, fund)).rejects.toThrow("code does not match");
  expect(browser.startAuthentication).not.toHaveBeenCalled();

  accountCode.mockRestore();
  getAccountCode();
  browser.startAuthentication.mockResolvedValue({ ...webAuthnResponse, id: "another-credential" });
  await expect(signPasskeyOwnerOperation(prepared, session, workspaceConfig, fund)).rejects.toThrow("passkey for the signed-in smart account");
});

import { createPublicKey } from "node:crypto";
import type { Page } from "@playwright/test";
import { xdr } from "@stellar/stellar-sdk";
import type { OwnerSession, PolicyInput, VaultDetail, VaultSummary } from "../../src/lib/api";
import { expandDestinationLines } from "../../src/lib/chains";
import type { BridgeRoute, BridgeTransfer } from "../../src/lib/bridge";
import { contractOwner, fundingOperation, preparedOperation, smartAccountLedger, usdc, walletWasmHash, workspaceConfig } from "../fixtures/owner-transaction";

export const owner = "GBYBJXVCEQL5DYT5DNFFBUPBDE7EQLUCXZY47H75PZPK5SRYVETD73ZB";
export const receiver = "GCWZMW4EPG5RTBMOSY5RZ2OBDFJU7DVN3IMGKVUEGLHH4O3LPMIYZARD";
export const vaultId = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4";
const newVaultId = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC2VZ";
const networkPassphrase = "Test SDF Network ; September 2015";
const signature = Buffer.alloc(64, 7).toString("base64");
export const stellarHash = "a1".repeat(32);
export const genlayerHash = `0x${"b2".repeat(32)}`;
export const challenge = "AgentPay sign-in\nNonce: authorized-test-challenge";

export function vaultFixture(name = "Forecast researcher"): VaultDetail {
  return {
    agent: { vaultId, name, status: "active" },
    policy: { mandate: "Buy weather data for the daily forecast.", perPayment: "5", weekly: "25", lifetime: "100", validUntil: "2099-11-30T12:00:00.000Z", recipients: [receiver], version: 1, bridgeEnabled: true },
    balance: "18.25",
    weeklySpent: "1.75",
    totalSpent: "1.75",
    payments: [
      { id: `0x${"c3".repeat(32)}`, recipient: receiver, amount: "1.75", service: "Weather API", purpose: "Daily forecast", policyVersion: 1, status: "settled", decision: "approved", reason: "Within the weather data mandate.", genlayerHash, transactionHash: stellarHash, createdAt: "2026-11-28T12:00:00.000Z", expiresAt: "2026-11-28T13:00:00.000Z" },
      { id: `0x${"d4".repeat(32)}`, recipient: receiver, amount: "4", service: "Market feed", purpose: "Equity prices", policyVersion: 1, status: "rejected", decision: "rejected", reason: "Market data is outside the mandate.", createdAt: "2026-11-28T12:00:00.000Z", expiresAt: "2026-11-28T13:00:00.000Z" },
    ],
  };
}

async function installWallet(page: Page, mainnet: boolean) {
  await page.addInitScript(({ address, signature, passphrase }) => {
    Object.defineProperty(window, "freighter", { value: true });
    const walletEvents: Array<{ type: string; blob?: string; accountToSign?: string; transactionXdr?: string; networkPassphrase?: string }> = [];
    Object.defineProperty(window, "agentPayWalletEvents", { value: walletEvents });
    window.addEventListener("message", (event) => {
      const request = event.data;
      if (event.source !== window || request?.source !== "FREIGHTER_EXTERNAL_MSG_REQUEST") return;
      walletEvents.push(request);
      const replies: Record<string, object> = {
        REQUEST_ACCESS: { publicKey: address },
        REQUEST_PUBLIC_KEY: { publicKey: address },
        REQUEST_NETWORK_DETAILS: { networkDetails: { network: "TESTNET", networkPassphrase: passphrase } },
        REQUEST_ALLOWED_STATUS: { isAllowed: true },
        SUBMIT_BLOB: { signedBlob: signature, signerAddress: address },
        SUBMIT_TRANSACTION: { signedTransaction: `signed-${request.transactionXdr}`, signerAddress: address },
      };
      window.postMessage({ source: "FREIGHTER_EXTERNAL_MSG_RESPONSE", messagedId: request.messageId, ...replies[request.type] }, window.location.origin);
    });
  }, { address: owner, signature, passphrase: mainnet ? "Public Global Stellar Network ; September 2015" : networkPassphrase });
}

export async function startFixture(page: Page, options: {
  mainnet?: boolean; empty?: boolean; signedIn?: boolean; failFirstConfirm?: boolean; passkeyOrigin?: string;
  telegramCode?: string; failFirstPair?: boolean; legacy?: boolean; bridge?: { route: BridgeRoute; quote: BridgeTransfer };
} = {}) {
  await installWallet(page, Boolean(options.mainnet));
  if (options.passkeyOrigin) {
    await page.route(`${workspaceConfig.rpcUrl}/**`, async (route) => {
      const headers = { "Access-Control-Allow-Origin": options.passkeyOrigin!, "Access-Control-Allow-Headers": "content-type" };
      const request = route.request();
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const { id, method } = request.postDataJSON();
      if (method !== "getLedgerEntries") return route.fulfill({ status: 400, headers });
      const { key, val } = smartAccountLedger();
      return route.fulfill({ headers, json: {
        jsonrpc: "2.0", id, result: { latestLedger: 50, entries: [{ key: key.toXdr("base64"), xdr: val.toXdr("base64"), lastModifiedLedgerSeq: 48 }] },
      } });
    });
  }
  let signedIn = Boolean(options.signedIn);
  let identity: OwnerSession = { address: owner };
  let registeredKey: string | undefined;
  let passkeyVerifications = 0;
  let issueCount = 0;
  let operationCount = 0;
  let failed = false;
  let failedPair = false;
  let bridge: BridgeTransfer | undefined;
  const base = vaultFixture();
  const original: VaultDetail = options.legacy ? { ...base, policy: { ...base.policy, bridgeEnabled: false, destinations: [] } } : options.passkeyOrigin ? {
    ...base, policy: { ...base.policy, daily: "10" }, dailySpent: "1.75",
    payments: [...base.payments, { ...base.payments[0], id: `0x${"e5".repeat(32)}`, service: "Observations x402",
      status: "awaiting_settlement", transactionHash: undefined }],
  } : base;
  const vaults = new Map<string, VaultDetail>(options.empty ? [] : [[vaultId, original]]);
  const records: Array<{ path: string; body: Record<string, unknown> | null }> = [];
  const pending = new Map<string, { vaultId?: string; body: Record<string, unknown>; checks: number; authEntry?: string }>();
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const { pathname: path } = new URL(request.url());
    const body = (request.postDataJSON() ?? null) as Record<string, unknown> | null;
    const ok = (data: unknown) => route.fulfill({ json: { success: true, data } });
    const error = (status: number, message: string, code = "FIXTURE_ERROR") => route.fulfill({ status, json: { success: false, error: { code, message } } });
    if (request.method() === "POST") records.push({ path, body });
    const rpId = options.passkeyOrigin && new URL(options.passkeyOrigin).hostname;
    const passkeys = rpId ? { ...workspaceConfig.fullOrbit!.passkeys!, rpId, walletWasmHash } : undefined;
    if (path === "/api/config") return ok({
      network: "stellar:testnet", networkPassphrase, rpcUrl: workspaceConfig.rpcUrl, usdcIssuer: receiver, usdcContract: passkeys ? usdc : vaultId,
      fullOrbit: { ...(passkeys ? { passkeys } : {}), v3: true, bridge: Boolean(options.bridge), ...(options.telegramCode ? { telegramBot: "PolicyPayDemoBot" } : {}) },
    });
    if (path === "/api/auth/session") return signedIn ? ok(identity) : error(401, "Connect your wallet.");
    if (rpId && path === "/api/auth/passkey/options") {
      const challenge = Buffer.alloc(32, body?.mode === "register" ? 10 : 20).toString("base64url");
      if (body?.mode === "register") return ok({ id: "registration", options: {
        rp: { id: rpId, name: "Stellar Policy Pay" },
        user: { id: Buffer.alloc(16, 5).toString("base64url"), name: "new wallet", displayName: "New wallet" },
        challenge, pubKeyCredParams: [{ type: "public-key", alg: -7 }],
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
      } });
      if (body?.mode === "login") return ok({ id: "login", options: { rpId, challenge, userVerification: "required" } });
      return error(400, "Invalid ceremony mode.");
    }
    if (rpId && path === "/api/auth/passkey/verify") {
      const response = body?.response as { id?: string; response?: { clientDataJSON?: string; publicKey?: string } } | undefined;
      if (!response?.id || !response.response?.clientDataJSON) return error(400, "Missing authenticator response.");
      const client = JSON.parse(Buffer.from(response.response.clientDataJSON, "base64url").toString()) as { type: string; origin: string; challenge: string };
      const registering = body?.id === "registration";
      const challenge = Buffer.alloc(32, registering ? 10 : 20).toString("base64url");
      if (client.type !== (registering ? "webauthn.create" : "webauthn.get") || client.origin !== options.passkeyOrigin || client.challenge !== challenge) {
        return error(400, "Unexpected passkey challenge.");
      }
      passkeyVerifications++;
      if (registering) {
        const publicKey = response.response.publicKey;
        if (!publicKey) return error(400, "Missing registered passkey public key.");
        const point = createPublicKey({ key: Buffer.from(publicKey, "base64url"), format: "der", type: "spki" }).export({ format: "jwk" });
        registeredKey = Buffer.concat([Buffer.of(4), Buffer.from(point.x!, "base64url"), Buffer.from(point.y!, "base64url")]).toString("hex");
      }
      if (passkeyVerifications === 1) return ok({ address: contractOwner, status: "pending", credentialId: response.id });
      identity = { address: contractOwner, credentialId: response.id, publicKey: registeredKey };
      signedIn = true;
      return ok({ ...identity, status: "ready" });
    }
    if (path === "/api/auth/challenge") return body?.address === owner ? ok({ challengeId: "fixture-id", message: challenge }) : error(400, "Invalid wallet.");
    if (path === "/api/auth/verify") {
      if (body?.address !== owner || body.challengeId !== "fixture-id" || body.signature !== signature) return error(400, "Invalid signature.");
      signedIn = true;
      identity = { address: owner };
      return ok({ address: owner });
    }
    if (path === "/api/auth/logout") { signedIn = false; return ok({}); }
    if (!signedIn) return error(401, "Sign in with your owner wallet.", "UNAUTHORIZED");
    if (path === "/api/owner/telegram/pair") {
      if (options.failFirstPair && !failedPair) { failedPair = true; return error(503, "Connection interrupted. Try again."); }
      return body?.code === options.telegramCode ? ok({ linked: true }) : error(400, "Invalid pairing code.");
    }
    if (path === "/api/owner/telegram/unlink") return ok({ linked: false });
    if (path === "/api/owner/agents") return ok(Array.from(vaults.values(), (vault) => vault.agent));
    if (path === "/api/owner/bridge/routes" && options.bridge) return ok({ routes: [options.bridge.route] });

    const id = path.split("/")[4];
    const vault = vaults.get(id);
    if (path === `/api/owner/agents/${id}/bridge-transfers` && vault && options.bridge) {
      if (request.method() === "GET") return ok(bridge ? [bridge] : []);
      const quote = options.bridge.quote;
      if (body?.direction !== "withdraw" || !quote.ownerOperation) return error(400, "Unexpected bridge request.");
      bridge = quote;
      pending.set(quote.ownerOperation.id, { vaultId: id, body: { ...body, type: "bridge_withdraw" }, checks: 0, authEntry: quote.ownerOperation.authEntry });
      return ok(bridge);
    }
    if (path === `/api/owner/agents/${id}`) return vault ? ok(vault) : error(404, "Vault missing.");
    if (path === `/api/owner/agents/${id}/credentials` && vault) return ok({ apiKey: `ap_test_key_${++issueCount}` });
    if (path === "/api/owner/setup" || path === `/api/owner/agents/${id}/actions` && vault) {
      const operationId = `fixture-operation-${++operationCount}`;
      if (!body) return error(400, "Missing operation.");
      if (body.type === "configure" && body.expectedVersion !== undefined && body.expectedVersion !== vault?.policy.version) {
        return error(409, "The vault policy changed. Reopen the form to start from the current policy.", "POLICY_CHANGED");
      }
      if (identity.address === contractOwner && body.type === "fund" && body.amount === "2.25") {
        const prepared = preparedOperation(fundingOperation(22_500_000n, id), { upgraded: true });
        pending.set(operationId, { vaultId: id, body, checks: 0, authEntry: prepared.authEntry });
        return ok({ ...prepared, id: operationId });
      }
      pending.set(operationId, { vaultId: id, body, checks: 0 });
      return ok({ id: operationId, xdr: `unsigned-${operationId}` });
    }
    if (path === "/api/owner/confirm") {
      const op = pending.get(String(body?.id));
      if (!op) return error(400, "Missing operation.");
      if (op.authEntry) {
        if (typeof body?.signedAuthEntry !== "string" || body.signedXdr) return error(400, "Expected the signed owner auth entry.");
        const expected = xdr.SorobanAuthorizationEntry.fromXdr(op.authEntry, "base64");
        const signed = xdr.SorobanAuthorizationEntry.fromXdr(body.signedAuthEntry, "base64");
        if (signed.credentials.type !== "sorobanCredentialsAddressV2" || signed.credentials.value.signature.type !== "scvMap" ||
            signed.rootInvocation.toXdr("base64") !== expected.rootInvocation.toXdr("base64")) return error(400, "Unexpected signed authorization.");
      } else if (body?.signedXdr !== `signed-unsigned-${body?.id}`) return error(400, "Invalid envelope.");
      if (options.failFirstConfirm && !failed) { failed = true; return error(503, "Connection interrupted. Try again."); }
      if (op.body.type === "fund" && op.checks++ === 0) return ok({ status: "pending" });
      if (op.body.type === "bridge_withdraw" && bridge) {
        bridge = { ...bridge, status: "awaiting_attestation", sourceTransactionHash: stellarHash };
        return ok({ status: "confirmed", vaultId: op.vaultId });
      }
      if (op.vaultId) {
        const existing = vaults.get(op.vaultId)!;
        if (["configure", "pause", "revoke"].includes(String(op.body.type))) vaults.delete(op.vaultId);
        vaults.set(op.vaultId, applyAction(existing, op.body));
        return ok({ status: "confirmed", vaultId: op.vaultId });
      }
      const fixture = vaultFixture(String(op.body.name));
      vaults.set(newVaultId, { ...fixture, agent: { ...fixture.agent, vaultId: newVaultId }, policy: toPolicy(op.body as PolicyInput, 1), balance: "0", totalSpent: "0", weeklySpent: "0", payments: [] });
      return ok({ status: "confirmed", vaultId: newVaultId });
    }
    return error(404, "Not found.");
  });
  const query = options.telegramCode ? `?telegram=${encodeURIComponent(options.telegramCode)}` : "";
  await page.goto(`${options.passkeyOrigin ?? ""}/workspace${query}`);
  return {
    records,
    expireSession: () => { signedIn = false; },
    updatePolicy: (changes: Partial<VaultDetail["policy"]>) => {
      const existing = vaults.get(vaultId)!;
      vaults.set(vaultId, { ...existing, policy: { ...existing.policy, ...changes } });
    },
  };
}

function applyAction(vault: VaultDetail, body: Record<string, unknown>) {
  if (body.type === "configure") {
    const input = body as PolicyInput;
    return { ...vault, agent: { ...vault.agent, status: "active" as const },
      policy: toPolicy(input, Number(vault.policy.version) + 1) };
  }
  if (body.type === "pause" || body.type === "revoke") {
    const status: VaultSummary["status"] = body.type === "pause" ? "paused" : "revoked";
    return { ...vault, agent: { ...vault.agent, status } };
  }
  const amount = Number(body.amount) * (body.type === "withdraw" ? -1 : 1);
  return { ...vault, balance: (Number(vault.balance) + amount).toFixed(2) };
}

function toPolicy(input: PolicyInput, version: number): VaultDetail["policy"] {
  const destinations = expandDestinationLines(input.destinations ?? []).map(({ chain, address }) => ({
    domain: chain.domain, chain: chain.slug, label: chain.label, family: chain.family, address,
  }));
  return { ...input, ...(destinations.length ? { destinations } : { destinations: undefined }), version, bridgeEnabled: true };
}

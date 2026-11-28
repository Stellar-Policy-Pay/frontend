import type { Page } from "@playwright/test";
import type { PolicyInput, VaultDetail, VaultSummary } from "../../src/lib/api";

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
    policy: { mandate: "Buy weather data for the daily forecast.", perPayment: "5", weekly: "25", lifetime: "100", validUntil: "2099-11-30T12:00:00.000Z", recipients: [receiver], version: 1 },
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

export async function startFixture(page: Page, options: { mainnet?: boolean; empty?: boolean; signedIn?: boolean; failFirstConfirm?: boolean } = {}) {
  await installWallet(page, Boolean(options.mainnet));
  let signedIn = Boolean(options.signedIn);
  let issueCount = 0;
  let operationCount = 0;
  let failed = false;
  const original = vaultFixture();
  const vaults = new Map<string, VaultDetail>(options.empty ? [] : [[vaultId, original]]);
  const records: Array<{ path: string; body: Record<string, unknown> | null }> = [];
  const pending = new Map<string, { vaultId?: string; body: Record<string, unknown>; checks: number }>();
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const { pathname: path } = new URL(request.url());
    const body = (request.postDataJSON() ?? null) as Record<string, unknown> | null;
    const ok = (data: unknown) => route.fulfill({ json: { success: true, data } });
    const error = (status: number, message: string) => route.fulfill({ status, json: { success: false, error: { code: "FIXTURE_ERROR", message } } });
    if (request.method() === "POST") records.push({ path, body });
    if (path === "/api/config") return ok({ network: "stellar:testnet", networkPassphrase, rpcUrl: "https://soroban-testnet.stellar.org", usdcIssuer: receiver, usdcContract: vaultId });
    if (path === "/api/auth/session") return signedIn ? ok({ address: owner }) : error(401, "Connect your wallet.");
    if (path === "/api/auth/challenge") return body?.address === owner ? ok({ challengeId: "fixture-id", message: challenge }) : error(400, "Invalid wallet.");
    if (path === "/api/auth/verify") {
      if (body?.address !== owner || body.challengeId !== "fixture-id" || body.signature !== signature) return error(400, "Invalid signature.");
      signedIn = true;
      return ok({ address: owner });
    }
    if (path === "/api/auth/logout") { signedIn = false; return ok({}); }
    if (!signedIn) return error(401, "Connect your wallet.");
    if (path === "/api/owner/agents") return ok(Array.from(vaults.values(), (vault) => vault.agent));

    const id = path.split("/")[4];
    const vault = vaults.get(id);
    if (path === `/api/owner/agents/${id}`) return vault ? ok(vault) : error(404, "Vault missing.");
    if (path === `/api/owner/agents/${id}/credentials` && vault) return ok({ apiKey: `ap_test_key_${++issueCount}` });
    if (path === "/api/owner/setup" || path === `/api/owner/agents/${id}/actions` && vault) {
      const operationId = `fixture-operation-${++operationCount}`;
      if (!body) return error(400, "Missing operation.");
      pending.set(operationId, { vaultId: id, body, checks: 0 });
      return ok({ id: operationId, xdr: `unsigned-${operationId}` });
    }
    if (path === "/api/owner/confirm") {
      const op = pending.get(String(body?.id));
      if (!op || body?.signedXdr !== `signed-unsigned-${body?.id}`) return error(400, "Invalid envelope.");
      if (options.failFirstConfirm && !failed) { failed = true; return error(503, "Connection interrupted. Try again."); }
      if (op.body.type === "fund" && op.checks++ === 0) return ok({ status: "pending" });
      if (op.vaultId) {
        const existing = vaults.get(op.vaultId)!;
        if (["configure", "pause", "revoke"].includes(String(op.body.type))) vaults.delete(op.vaultId);
        vaults.set(op.vaultId, applyAction(existing, op.body));
        return ok({ status: "confirmed", vaultId: op.vaultId });
      }
      const fixture = vaultFixture(String(op.body.name));
      vaults.set(newVaultId, { ...fixture, agent: { ...fixture.agent, vaultId: newVaultId }, policy: { ...op.body as PolicyInput, version: 1 }, balance: "0", totalSpent: "0", weeklySpent: "0", payments: [] });
      return ok({ status: "confirmed", vaultId: newVaultId });
    }
    return error(404, "Not found.");
  });
  await page.goto("/workspace");
  return { records };
}

function applyAction(vault: VaultDetail, body: Record<string, unknown>) {
  if (body.type === "configure") return { ...vault, agent: { ...vault.agent, status: "active" as const }, policy: { ...(body as PolicyInput), version: Number(vault.policy.version) + 1 } };
  if (body.type === "pause" || body.type === "revoke") {
    const status: VaultSummary["status"] = body.type === "pause" ? "paused" : "revoked";
    return { ...vault, agent: { ...vault.agent, status } };
  }
  const amount = Number(body.amount) * (body.type === "withdraw" ? -1 : 1);
  return { ...vault, balance: (Number(vault.balance) + amount).toFixed(2) };
}

import { expect, test } from "@playwright/test";
import type { BridgeRequest, BridgeRoute, BridgeTransfer } from "../../src/lib/bridge";
import { approvalHash, chain, depositHash, owner as evmOwner, route as evmRoute, transfer as evmTransfer } from "../fixtures/evm-deposit";
import { contractOwner, workspaceConfig } from "../fixtures/owner-transaction";
import { stellarHash, vaultFixture, vaultId } from "./fixture";

const address = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
const sourceTransactionHash = "2".repeat(80);
const route: BridgeRoute = {
  label: "Solana Devnet", family: "solana", domain: 5, usdc: address,
  tokenMessenger: "CCTPV2vPZJS2u2BBsUoscuikbYjnpFmbFsvVuJdgUMQe",
  transactionExplorer: "https://explorer.solana.com/tx/{hash}?cluster=devnet",
  depositEnabled: true, withdrawEnabled: false,
};

test("preserves cross-chain progress through stale and failed status requests", async ({ page }) => {
  await page.clock.install();
  const preview: BridgeTransfer = {
    id: `0x${"a4".repeat(32)}`, direction: "deposit", domain: 5, vaultId, status: "awaiting_signature", amount: "2.25",
    quote: { amountUnits: "2250000", maxFeeUnits: "25000", netAmountUnits: "2225000" },
    deposit: { family: "solana", intent: { sourceAddress: address, destinationAddress: vaultId }, burn: { data: "external-wallet-fixture" } },
  };
  const detail = vaultFixture();
  let transfer: BridgeTransfer | undefined;
  let accepted: BridgeRequest | undefined;
  let deferNextList = false;
  let resumeList: (() => void) | undefined;
  let failNextList = false;
  const transfersPath = `/api/owner/agents/${vaultId}/bridge-transfers`;
  await page.route("**/api/**", async (request) => {
    const { pathname } = new URL(request.request().url());
    const respond = (data: unknown) => request.fulfill({ json: { success: true, data } });
    if (pathname === "/api/config") return respond({ ...workspaceConfig, fullOrbit: { ...workspaceConfig.fullOrbit, bridge: true } });
    if (pathname === "/api/auth/session") return respond({ address: contractOwner });
    if (pathname === "/api/owner/agents") return respond([detail.agent]);
    if (pathname === `/api/owner/agents/${vaultId}`) return respond({
      ...detail, policy: { ...detail.policy, daily: "10" }, dailySpent: "1.75", balance: transfer?.status === "complete" ? "20.475" : detail.balance,
    });
    if (pathname === "/api/owner/bridge/routes") return respond({ routes: [route] });
    if (pathname === transfersPath) {
      if (request.request().method() === "GET") {
        if (failNextList) {
          failNextList = false;
          return request.fulfill({ status: 503, json: { success: false, error: { message: "Bridge status is temporarily unavailable." } } });
        }
        const snapshot = transfer ? [transfer] : [];
        if (deferNextList) {
          deferNextList = false;
          await new Promise<void>(resolve => { resumeList = resolve; });
        }
        return respond(snapshot);
      }
      accepted = request.request().postDataJSON() as BridgeRequest;
      transfer = preview;
      return respond(transfer);
    }
    if (pathname.endsWith("/submit") && request.request().postDataJSON().sourceTransactionHash === sourceTransactionHash) {
      transfer = { ...preview, status: "awaiting_attestation", sourceTransactionHash };
      return respond(transfer);
    }
    return request.fulfill({ status: 404, json: { success: false, error: { code: "NOT_FOUND", message: "Unexpected fixture request." } } });
  });

  await page.goto("/workspace");
  await expect(page.getByRole("progressbar", { name: "Daily spend" })).toHaveAttribute("value", "17.5");
  await page.getByRole("button", { name: "Fund from another chain" }).click();
  const funding = page.getByRole("dialog", { name: "Fund from another chain" });
  await funding.getByLabel("Source chain").selectOption("5");
  await funding.getByLabel("Source wallet address").fill(address);
  await funding.getByLabel("Amount (USDC)").fill("2.25");
  await funding.getByRole("button", { name: "Review transfer" }).click();
  await expect(funding.getByText("2.225 USDC")).toBeVisible();
  await expect(funding.getByRole("link", { name: "Download prepared deposit" })).toBeVisible();
  expect(accepted).toMatchObject({ direction: "deposit", domain: 5, amount: "2.25", sourceAddress: address, idempotencyKey: expect.any(String) });
  deferNextList = true;
  await page.clock.fastForward(8_100);
  await expect.poll(() => Boolean(resumeList)).toBe(true);
  await funding.getByLabel("Source transaction ID").fill(sourceTransactionHash);
  await funding.getByRole("button", { name: "Track source transaction" }).click();

  const progress = page.getByRole("region", { name: "Cross-chain USDC" });
  await expect(progress.getByText("Waiting for Circle attestation")).toBeVisible();
  await expect(progress.getByRole("link", { name: "Source transaction" })).toHaveAttribute("href", `https://explorer.solana.com/tx/${sourceTransactionHash}?cluster=devnet`);
  await expect(progress.getByRole("link", { name: "Destination receipt" })).toHaveCount(0);
  const staleResponse = page.waitForResponse(response => new URL(response.url()).pathname === transfersPath && response.request().method() === "GET");
  resumeList!();
  await (await staleResponse).finished();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(progress.getByText("Waiting for Circle attestation")).toBeVisible();

  failNextList = true;
  await page.clock.fastForward(8_100);
  await expect(progress.getByRole("alert")).toContainText("Bridge status is temporarily unavailable.");

  transfer = { ...preview, status: "minting", sourceTransactionHash, destinationTransactionHash: stellarHash };
  await page.clock.fastForward(8_100);
  await expect(progress.getByText("Minting USDC")).toBeVisible();
  await expect(progress.getByRole("alert")).toHaveCount(0);
  await expect(progress.getByRole("link", { name: "Destination transaction" })).toBeVisible();
  await expect(progress.getByText("Verified on destination")).toHaveCount(0);

  transfer = { ...transfer, status: "complete" };
  await page.clock.fastForward(8_100);
  await expect(progress.getByText("Verified on destination")).toBeVisible();
  await expect(progress.getByRole("link", { name: "Destination receipt" })).toHaveAttribute("href", `https://stellar.expert/explorer/testnet/tx/${stellarHash}`);
  await expect(page.getByText("20.475 USDC", { exact: true })).toBeVisible();
});

test("shows an expired withdrawal in the open quote and lets the owner start a new quote", async ({ page }) => {
  const now = new Date("2026-12-12T12:00:00Z");
  await page.clock.install({ time: now });
  const preview: BridgeTransfer = {
    id: `0x${"a5".repeat(32)}`, direction: "withdraw", domain: evmRoute.domain, vaultId, status: "awaiting_signature", amount: "2.25",
    quote: { amountUnits: "2250000", maxFeeUnits: "25000", netAmountUnits: "2225000" },
    destinationAddress: evmOwner,
    ownerOperation: { id: "prepared-quote", xdr: "fixture", mintRecipient: "0x0", maxFeeUnits: "250000", validUntil: now.getTime() / 1000 + 6 },
  };
  const detail = vaultFixture();
  let transfer = preview;
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const respond = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (pathname === "/api/config") return respond({ ...workspaceConfig, fullOrbit: { ...workspaceConfig.fullOrbit, bridge: true } });
    if (pathname === "/api/auth/session") return respond({ address: contractOwner });
    if (pathname === "/api/owner/agents") return respond([detail.agent]);
    if (pathname === `/api/owner/agents/${vaultId}`) return respond({ ...detail, policy: { ...detail.policy, daily: "10" } });
    if (pathname === "/api/owner/bridge/routes") return respond({ routes: [evmRoute] });
    if (pathname === `/api/owner/agents/${vaultId}/bridge-transfers`) return respond([transfer]);
    return route.fulfill({ status: 404 });
  });

  await page.goto("/workspace");
  await page.getByRole("button", { name: "Continue transfer" }).click();
  const withdrawal = page.getByRole("dialog", { name: "Withdraw to another chain" });
  await expect(withdrawal.getByRole("button", { name: "Sign with passkey" })).toBeEnabled();
  await page.clock.fastForward(8_100);
  await expect(withdrawal.getByRole("status")).toContainText("This withdrawal quote expired.");
  await expect(withdrawal.getByRole("button", { name: "Sign with passkey" })).toHaveCount(0);

  transfer = { ...preview, status: "failed", ownerOperation: undefined, error: "CCTP_QUOTE_EXPIRED" };
  await page.clock.fastForward(8_100);
  await withdrawal.getByRole("button", { name: "Close", exact: true }).click();
  const bridge = page.getByRole("region", { name: "Cross-chain USDC" });
  await expect(bridge.getByRole("status")).toContainText("Withdrawal quote expired");
  await expect(bridge.getByRole("button", { name: "Continue transfer" })).toHaveCount(0);
  await bridge.getByRole("button", { name: "Withdraw to another chain" }).click();
  await expect(withdrawal.getByRole("button", { name: "Review transfer" })).toBeEnabled();
});

test("recovers a broadcast EVM deposit after a tracking failure and a reload", async ({ page }) => {
  await page.addInitScript(({ address, chainId, approval, burn, messenger }) => {
    Object.defineProperty(window, "ethereum", { value: { request: async ({ method, params }: { method: string; params?: { to: string }[] }) => {
      if (method === "eth_chainId") return chainId;
      if (method === "eth_requestAccounts" || method === "eth_accounts") return [address];
      if (method === "eth_estimateGas" || method === "eth_gasPrice") return "0x1";
      if (method === "eth_getTransactionReceipt") return { status: "0x1" };
      if (method === "wallet_getCapabilities") return {};
      if (method === "eth_sendTransaction" && params?.[0]?.to !== messenger) return approval;
      if (method === "eth_sendTransaction") {
        const burns = Number(sessionStorage.getItem("fixture-burns") ?? 0);
        sessionStorage.setItem("fixture-burns", String(burns + 1));
        return burn;
      }
      throw new Error(`Unexpected wallet call: ${method}`);
    } } });
  }, { address: evmOwner, chainId: chain, approval: approvalHash, burn: depositHash, messenger: evmRoute.tokenMessenger });

  const id = evmTransfer.vaultId;
  const detail = vaultFixture();
  const agent = { ...detail.agent, vaultId: id };
  const submitted: string[] = [];
  let transfer: BridgeTransfer | undefined;
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const respond = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (pathname === "/api/config") return respond({ ...workspaceConfig, fullOrbit: { ...workspaceConfig.fullOrbit, bridge: true } });
    if (pathname === "/api/auth/session") return respond({ address: contractOwner });
    if (pathname === "/api/owner/agents") return respond([agent]);
    if (pathname === `/api/owner/agents/${id}`) return respond({ ...detail, agent, policy: { ...detail.policy, daily: "10" }, dailySpent: "1.75" });
    if (pathname === "/api/owner/bridge/routes") return respond({ routes: [evmRoute] });
    if (pathname === `/api/owner/agents/${id}/bridge-transfers`) {
      if (request.method() === "GET") return respond(transfer ? [transfer] : []);
      transfer = evmTransfer;
      return respond(transfer);
    }
    if (pathname === `/api/owner/agents/${id}/bridge-transfers/${evmTransfer.id}/submit`) {
      submitted.push(request.postDataJSON().sourceTransactionHash);
      if (submitted.length === 1) return route.fulfill({ status: 503, json: { success: false, error: { message: "Tracking is temporarily unavailable." } } });
      transfer = { ...evmTransfer, status: "awaiting_attestation", sourceTransactionHash: submitted.at(-1) };
      return respond(transfer);
    }
    return route.fulfill({ status: 404 });
  });

  await page.goto("/workspace");
  await page.getByRole("button", { name: "Fund from another chain" }).click();
  const funding = page.getByRole("dialog", { name: "Fund from another chain" });
  await funding.getByRole("button", { name: "Connect EVM wallet" }).click();
  await expect(funding.getByLabel("Source wallet address")).toHaveValue(evmOwner);
  await funding.getByLabel("Amount (USDC)").fill(evmTransfer.amount);
  await funding.getByRole("button", { name: "Review transfer" }).click();
  await funding.getByRole("button", { name: "Send from EVM wallet" }).click();
  await expect(funding.getByRole("alert")).toHaveText("Tracking is temporarily unavailable.");

  await page.reload();
  await page.getByRole("button", { name: "Continue transfer" }).click();
  await expect(funding.getByRole("button", { name: "Send from EVM wallet" })).toHaveCount(0);
  await expect(funding.getByLabel("Source transaction ID")).toHaveValue(depositHash);
  await funding.getByRole("button", { name: "Track source transaction" }).click();
  await expect(page.getByText("Waiting for Circle attestation")).toBeVisible();
  expect(submitted).toEqual([depositHash, depositHash]);
  expect(await page.evaluate(() => sessionStorage.getItem("fixture-burns"))).toBe("1");
});

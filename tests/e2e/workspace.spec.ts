import { expect, test } from "@playwright/test";
import { Contract, xdr } from "@stellar/stellar-sdk";
import type { BridgeTransfer } from "../../src/lib/bridge";
import { owner as bridgeRecipient, route as bridgeRoute } from "../fixtures/evm-deposit";
import { i128, preparedOperation } from "../fixtures/owner-transaction";
import { challenge, genlayerHash, owner, receiver, startFixture, stellarHash, vaultId } from "./fixture";

test("onboards with a passkey and authorizes funding and a scoped bridge withdrawal", async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!);
  if (origin.hostname === "127.0.0.1") origin.hostname = "localhost";
  const authenticator = await context.newCDPSession(page);
  await authenticator.send("WebAuthn.enable");
  await authenticator.send("WebAuthn.addVirtualAuthenticator", { options: {
    protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
  } });
  const bridgeId = Buffer.alloc(32, 9);
  const recipient = Buffer.from(bridgeRecipient.slice(2).padStart(64, "0"), "hex");
  const validUntil = Math.floor(Date.now() / 1000) + 300;
  const call = new Contract(vaultId).call("bridge_withdraw", xdr.ScVal.scvBytes(bridgeId), i128(12_500_000n),
    xdr.ScVal.scvU32(bridgeRoute.domain), xdr.ScVal.scvBytes(recipient), i128(10_000n), xdr.ScVal.scvU64(BigInt(validUntil)));
  const quote: BridgeTransfer = {
    id: `0x${bridgeId.toString("hex")}`, vaultId, direction: "withdraw", domain: bridgeRoute.domain,
    amount: "1.25", status: "awaiting_signature", destinationAddress: bridgeRecipient,
    quote: { amountUnits: "1250000", maxFeeUnits: "1000", netAmountUnits: "1249000" },
    ownerOperation: { ...preparedOperation(call, { upgraded: true }), id: "bridge-withdrawal-fixture",
      mintRecipient: `0x${recipient.toString("hex")}`, maxFeeUnits: "10000", validUntil },
  };
  const { records } = await startFixture(page, { passkeyOrigin: origin.origin, bridge: { route: bridgeRoute, quote } });
  await page.getByRole("button", { name: "Create passkey" }).click({ timeout: 7_000 });
  await expect(page.getByRole("status")).toContainText("Smart account setup is pending");
  await page.getByRole("button", { name: "Sign in with passkey" }).click();
  await expect(page.getByRole("heading", { name: "Forecast researcher" })).toBeVisible();
  expect(records.filter(({ path }) => path === "/api/auth/passkey/options").map(({ body }) => body)).toEqual([{ mode: "register" }, { mode: "login" }]);
  await expect(page.getByRole("progressbar", { name: "Daily spend" })).toHaveAttribute("value", "17.5");
  await page.getByRole("button", { name: "Fund vault" }).click();
  await page.getByLabel("Amount (USDC)").fill("2.25");
  await page.getByRole("button", { name: "Sign with passkey" }).click();
  await page.getByRole("button", { name: "Check status" }).click({ timeout: 12_000 });
  await expect(page.getByText("20.50 USDC", { exact: true })).toBeVisible();
  const confirmations = records.filter(({ path }) => path === "/api/owner/confirm");
  expect(confirmations).toHaveLength(2);
  expect(confirmations[0].body).toEqual({ id: "fixture-operation-1", signedAuthEntry: expect.any(String) });
  expect(confirmations[1].body).toEqual(confirmations[0].body);

  await page.getByRole("tab", { name: /Request history/ }).click();
  const pendingPayment = page.getByRole("row", { name: /Observations x402/ });
  await expect(pendingPayment.getByText("Awaiting settlement")).toBeVisible();
  await expect(pendingPayment.getByRole("link", { name: /receipt/i })).toHaveCount(0);
  await page.getByRole("tab", { name: "Funding & access" }).click();
  await page.getByRole("button", { name: "Withdraw to another chain" }).click();
  const withdrawal = page.getByRole("dialog", { name: "Withdraw to another chain" });
  await withdrawal.getByLabel("Recipient EVM wallet address").fill(bridgeRecipient);
  await withdrawal.getByLabel("Amount (USDC)").fill(quote.amount);
  await withdrawal.getByRole("button", { name: "Review transfer" }).click();
  await expect(withdrawal.getByText("1.249 USDC")).toBeVisible();
  await withdrawal.getByRole("button", { name: "Sign with passkey" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Stellar withdrawal confirmed" })).toBeVisible();
  const withdrawalConfirm = records.find(({ path, body }) => path === "/api/owner/confirm" && body?.id === "bridge-withdrawal-fixture");
  expect(withdrawalConfirm?.body).toEqual({ id: "bridge-withdrawal-fixture", signedAuthEntry: expect.any(String) });

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Connect wallet" })).toBeVisible();
});

test("restores a Telegram pairing after reload and clears it after linking", async ({ page }) => {
  const code = Buffer.alloc(32, 9).toString("base64url");
  const { records } = await startFixture(page, { telegramCode: code, failFirstPair: true });
  await expect(page).toHaveURL(/\/workspace$/);
  await expect(page.getByText("Sign in to link your Telegram chat.")).toBeVisible({ timeout: 7_000 });
  await page.reload();
  await expect(page.getByText("Sign in to link your Telegram chat.")).toBeVisible();
  await expect(page).toHaveURL(/\/workspace$/);
  await page.getByRole("button", { name: "Connect wallet" }).click();
  expect(records.some(({ path }) => path === "/api/owner/telegram/pair")).toBe(false);
  await page.getByRole("button", { name: "Link Telegram chat" }).click();
  await expect(page.getByRole("region", { name: "Telegram" }).getByRole("alert")).toContainText("Connection interrupted. Try again.");
  await page.reload();
  await page.getByRole("button", { name: "Link Telegram chat" }).click();
  await expect(page.getByText("Telegram chat connected.")).toBeVisible();
  expect(records.filter(({ path }) => path === "/api/owner/telegram/pair").map(({ body }) => body)).toEqual([{ code }, { code }]);
  await page.reload();
  await expect(page.getByRole("button", { name: "Disconnect Telegram" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Link Telegram chat" })).toHaveCount(0);
  await page.getByRole("button", { name: "Disconnect Telegram" }).click();
  await expect(page.getByText("Telegram chat disconnected.")).toBeVisible();
});

test("signs SEP-53 login and inspects GenLayer and Stellar evidence", async ({ page }) => {
  const { records } = await startFixture(page);
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await expect(page.getByRole("heading", { name: "Forecast researcher" })).toBeVisible();
  const [challengeRequest, verify] = records;
  expect(challengeRequest.body?.address).toBe(owner);
  expect(verify.body?.challengeId).toBe("fixture-id");
  const signed = await page.evaluate(() => Reflect.get(window, "agentPayWalletEvents").find((event: { type: string }) => event.type === "SUBMIT_BLOB"));
  expect(signed).toMatchObject({ blob: challenge, accountToSign: owner, networkPassphrase: "Test SDF Network ; September 2015" });

  await page.getByRole("tab", { name: /Request history/ }).click();
  const paid = page.getByRole("row", { name: /Weather API/ });
  await paid.getByText("Approved", { exact: true }).click();
  await expect(paid.getByText(genlayerHash)).toBeVisible();
  await expect(paid.getByText("Within the weather data mandate.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Stellar receipt for Weather API" })).toHaveAttribute("href", `https://stellar.expert/explorer/testnet/tx/${stellarHash}`);
  const rejected = page.getByRole("row", { name: /Market feed/ });
  await expect(rejected.getByRole("link", { name: /receipt/i })).toHaveCount(0);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Connect wallet" })).toBeVisible();
});

test("returns an expired owner session to sign-in and restores the workspace", async ({ page }) => {
  const { expireSession } = await startFixture(page, { signedIn: true });
  const vault = page.getByRole("heading", { name: "Forecast researcher" });
  await expect(vault).toBeVisible();
  expireSession();
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  const error = page.getByRole("main").getByRole("alert");
  await expect(error).toContainText("Your session expired. Sign in again.");
  await expect(vault).toHaveCount(0);
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await expect(vault).toBeVisible();
  await expect(error).toHaveCount(0);
});

test("opens a second vault and keeps policy and key controls scoped to the selection", async ({ page }) => {
  const { records } = await startFixture(page, { signedIn: true });
  await page.getByRole("button", { name: "New agent vault" }).click();
  const create = page.getByRole("dialog", { name: "Create agent vault" });
  await create.getByLabel("Agent name").fill("Field data buyer");
  const mandate = "🧭".repeat(4000);
  await create.getByLabel("Spending mandate").fill(mandate);
  expect(Array.from(await create.getByLabel("Spending mandate").inputValue())).toHaveLength(4000);
  await create.getByLabel("Allowed recipients").fill(receiver);
  await create.getByRole("button", { name: "Sign transaction" }).click();
  await expect(page.getByRole("heading", { name: "Field data buyer" })).toBeVisible();
  await page.getByRole("tab", { name: /Request history/ }).click();
  await expect(page.getByText("No payment requests for this vault yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Field data buyer" })).toHaveAttribute("aria-current", "true");
  expect(records.find(({ path }) => path === "/api/owner/setup")?.body?.mandate).toBe(mandate);

  await page.getByRole("tab", { name: "Funding & access" }).click();
  await page.getByRole("button", { name: "Issue or rotate key" }).click();
  const credentials = page.getByRole("dialog", { name: "Vault API key" });
  await credentials.getByRole("button", { name: "Issue new key" }).click();
  await expect(credentials.getByRole("textbox", { name: "API key" })).toHaveValue("ap_test_key_1");
  await credentials.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("textbox", { name: "API key" })).toHaveCount(0);
  await page.getByRole("button", { name: "Issue or rotate key" }).click();
  await credentials.getByRole("button", { name: "Issue new key" }).click();
  await expect(credentials.getByRole("textbox", { name: "API key" })).toHaveValue("ap_test_key_2");
  await page.keyboard.press("Escape");
  const keyRequests = records.filter((request) => request.path.endsWith("/credentials"));
  expect(keyRequests).toHaveLength(2);
  expect(keyRequests[0].path).toBe(keyRequests[1].path);

  await page.getByRole("button", { name: "Forecast researcher" }).click();
  await expect(page.getByRole("heading", { name: "Forecast researcher" })).toBeVisible();
  await page.getByRole("tab", { name: "Policy" }).click();
  await expect(page.getByText("Buy weather data for the daily forecast.")).toBeVisible();
});

test("keeps an open policy draft tied to the reviewed version and shows when the mandate needs to be restored", async ({ page }) => {
  const { records, updatePolicy } = await startFixture(page, { signedIn: true });
  await page.getByRole("tab", { name: "Policy" }).click();
  const edit = page.getByRole("button", { name: "Edit policy" });
  await edit.click();
  const draft = page.getByRole("dialog", { name: "Edit spending policy" });
  await draft.getByLabel("Spending mandate").fill("Buy the latest reports for this draft.");
  updatePolicy({ version: 2, mandate: "", textAvailable: false, synchronized: false });
  await draft.getByRole("button", { name: "Sign transaction" }).click();
  await expect(draft.getByRole("alert")).toContainText("The vault policy changed.");
  expect(records.filter(({ path }) => path.endsWith("/actions")).map(({ body }) => body?.expectedVersion)).toEqual([1]);
  expect(records.some(({ path }) => path === "/api/owner/confirm")).toBe(false);

  await draft.getByRole("button", { name: "Cancel" }).click();
  const policy = page.getByRole("region", { name: "Spending policy" });
  await expect(policy.getByText("Version 2")).toBeVisible();
  await expect(policy.getByRole("status")).toContainText("The on-chain policy changed.");
  await expect(policy.getByText("Mandate text is unavailable for this on-chain version.")).toBeVisible();
  await edit.click();
  await expect(draft.getByLabel("Spending mandate")).toBeEmpty();
  await draft.getByLabel("Spending mandate").fill("Buy weather API data for the new report.");
  await draft.getByRole("button", { name: "Sign transaction" }).click();
  await expect(policy.getByText("Buy weather API data for the new report.")).toBeVisible();
  expect(records.filter(({ path }) => path.endsWith("/actions")).map(({ body }) => body?.expectedVersion)).toEqual([1, 2]);
});

test("guides a legacy vault owner to create a CCTP-enabled replacement", async ({ page }) => {
  const destination = "0x5905c9Dea6Ae52AA0947D8F7F218263889eDfC4E";
  const { records } = await startFixture(page, { signedIn: true, legacy: true });
  await page.getByRole("tab", { name: "Policy" }).click();
  const policy = page.getByRole("region", { name: "Spending policy" });
  await expect(policy.getByText("Legacy vault contract", { exact: true })).toBeVisible();
  await policy.getByRole("button", { name: "Edit policy" }).click();
  const edit = page.getByRole("dialog", { name: "Edit spending policy" });
  await expect(edit.getByLabel("Cross-chain destinations")).toHaveCount(0);
  await expect(edit.getByText("Cross-chain destinations require the V3 vault contract.")).toBeVisible();
  await edit.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("button", { name: "Create CCTP-enabled vault" }).click();
  const create = page.getByRole("dialog", { name: "Create CCTP-enabled vault" });
  await expect(create.getByLabel("Agent name")).toHaveValue("Forecast researcher CCTP");
  await expect(create.getByLabel("Spending mandate")).toHaveValue("Buy weather data for the daily forecast.");
  await create.getByLabel("Cross-chain destinations").fill(destination);
  await create.getByRole("button", { name: "Sign transaction" }).click();
  await expect(page.getByRole("heading", { name: "Forecast researcher CCTP" })).toBeVisible();
  expect(records.find(({ path }) => path === "/api/owner/setup")?.body?.destinations).toEqual([destination]);
});

test("recovers a signed funding request and supports withdraw, pause, resume, and revoke", async ({ page }) => {
  const { records } = await startFixture(page, { signedIn: true, failFirstConfirm: true });
  await page.getByRole("button", { name: "Fund vault" }).click();
  await page.getByLabel("Amount (USDC)").fill("2.25");
  await page.getByRole("button", { name: "Sign transaction" }).click();
  await expect(page.getByText("Stellar confirmation pending")).toBeVisible();
  await expect(page.getByText("Connection interrupted. Try again.")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Fund vault" })).toBeDisabled();
  await expect(page.getByText("Vault funded.")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText("20.50 USDC", { exact: true })).toBeVisible();
  const confirms = records.filter((request) => request.path === "/api/owner/confirm");
  expect(confirms).toHaveLength(3);
  expect(confirms.every((request) => request.body?.signedXdr === confirms[0].body?.signedXdr)).toBe(true);

  await page.getByRole("button", { name: "Withdraw" }).click();
  await page.getByLabel("Amount (USDC)").fill("999");
  await page.getByRole("button", { name: "Sign transaction" }).click();
  await expect(page.getByText("Enter an amount within the current vault balance.")).toBeVisible();
  await page.getByLabel("Amount (USDC)").fill("0.50");
  await page.getByRole("button", { name: "Sign transaction" }).click();
  await expect(page.getByText("20.00 USDC", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("button", { name: "Sign transaction" }).click();
  await page.getByRole("tab", { name: "Policy" }).click();
  await expect(page.getByRole("button", { name: "Resume with policy" })).toBeVisible();
  await page.getByRole("button", { name: "Resume with policy" }).click();
  await page.getByLabel("Spending mandate").fill("Buy regional weather data only.");
  await page.getByRole("button", { name: "Sign transaction" }).click();
  await expect(page.getByText("Buy regional weather data only.")).toBeVisible();

  await page.getByRole("tab", { name: "Funding & access" }).click();
  await page.getByRole("button", { name: "Revoke", exact: true }).click();
  await page.getByRole("checkbox", { name: "Revoke agent spending for this vault" }).check();
  await page.getByRole("button", { name: "Sign transaction" }).click();
  await expect(page.getByText("Vault spending is revoked.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Issue or rotate key" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Withdraw" })).toBeEnabled();
  await page.getByRole("tab", { name: "Policy" }).click();
  await page.getByRole("button", { name: "Reactivate with policy" }).click();
  await page.getByRole("button", { name: "Sign transaction" }).click();
  await page.getByRole("tab", { name: "Funding & access" }).click();
  await expect(page.getByRole("button", { name: "Issue or rotate key" })).toBeEnabled();
});

test("recovers from an incompatible wallet network and fits a phone viewport", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const { records } = await startFixture(page, { mainnet: true });
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Switch your wallet to Stellar Testnet");
  await expect(page.getByRole("button", { name: "Connect wallet" })).toBeEnabled();
  expect(records).toHaveLength(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

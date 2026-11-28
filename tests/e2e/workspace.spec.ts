import { expect, test } from "@playwright/test";
import { challenge, genlayerHash, owner, receiver, startFixture, stellarHash } from "./fixture";

test("signs SEP-53 login and inspects GenLayer and Stellar evidence", async ({ page }) => {
  const { records } = await startFixture(page);
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await expect(page.getByRole("heading", { name: "Forecast researcher" })).toBeVisible();
  const [challengeRequest, verify] = records;
  expect(challengeRequest.body?.address).toBe(owner);
  expect(verify.body?.challengeId).toBe("fixture-id");
  const signed = await page.evaluate(() => Reflect.get(window, "agentPayWalletEvents").find((event: { type: string }) => event.type === "SUBMIT_BLOB"));
  expect(signed).toMatchObject({ blob: challenge, accountToSign: owner, networkPassphrase: "Test SDF Network ; September 2015" });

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

test("opens a second vault and keeps policy and key controls scoped to the selection", async ({ page }) => {
  const { records } = await startFixture(page, { signedIn: true });
  await page.getByRole("button", { name: "New agent vault" }).click();
  const create = page.getByRole("dialog", { name: "Create agent vault" });
  await create.getByLabel("Agent name").fill("Field data buyer");
  await create.getByLabel("Spending mandate").fill("Buy crop data from the listed vendor.");
  await create.getByLabel("Allowed recipients").fill(receiver);
  await create.getByRole("button", { name: "Sign transaction" }).click();
  await expect(page.getByRole("heading", { name: "Field data buyer" })).toBeVisible();
  await expect(page.getByText("No payment requests for this vault yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Field data buyer" })).toHaveAttribute("aria-current", "true");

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
  await expect(page.getByText("Buy weather data for the daily forecast.")).toBeVisible();
});

test("recovers a signed funding request and supports withdraw, pause, resume, and revoke", async ({ page }) => {
  const { records } = await startFixture(page, { signedIn: true, failFirstConfirm: true });
  await page.getByRole("button", { name: "Fund vault" }).click();
  await page.getByLabel("Amount (USDC)").fill("2.25");
  await page.getByRole("button", { name: "Sign transaction" }).click();
  await expect(page.getByText("Connection interrupted. Try again.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Fund vault" })).toBeDisabled();
  await page.getByRole("button", { name: "Check status" }).click();
  await expect(page.getByText("Stellar confirmation pending")).toBeVisible();
  await page.getByRole("button", { name: "Check status" }).click();
  await expect(page.getByText("Vault funded.")).toBeVisible();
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
  await expect(page.getByRole("button", { name: "Resume with policy" })).toBeVisible();
  await page.getByRole("button", { name: "Resume with policy" }).click();
  await page.getByLabel("Spending mandate").fill("Buy regional weather data only.");
  await page.getByRole("button", { name: "Sign transaction" }).click();
  await expect(page.getByText("Buy regional weather data only.")).toBeVisible();

  await page.getByRole("button", { name: "Revoke", exact: true }).click();
  await page.getByRole("checkbox", { name: "Revoke agent spending for this vault" }).check();
  await page.getByRole("button", { name: "Sign transaction" }).click();
  await expect(page.getByText("Vault spending is revoked.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Issue or rotate key" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Withdraw" })).toBeEnabled();
  await page.getByRole("button", { name: "Reactivate with policy" }).click();
  await page.getByRole("button", { name: "Sign transaction" }).click();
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

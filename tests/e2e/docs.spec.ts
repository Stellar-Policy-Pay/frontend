import { expect, test } from "@playwright/test";

test("opens the developer guide and finds a runnable request and the ledger receipt", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Docs", exact: true }).click();
  await expect(page).toHaveURL(/\/docs$/);
  await expect(page.getByRole("heading", { name: "Developer documentation" })).toBeVisible();

  const contents = page.getByRole("navigation", { name: "Guide sections" });
  await contents.getByRole("link", { name: "REST API" }).click();
  await expect(page).toHaveURL(/\/docs#rest$/);
  await expect(page.getByRole("button", { name: "Copy submit a payment" })).toBeVisible();
  await expect(page.locator("#rest code").filter({ hasText: "idempotencyKey" }).first()).toBeVisible();

  await contents.getByRole("link", { name: "Verify a payment" }).click();
  await expect(page).toHaveURL(/\/docs#verification$/);
  await expect(page.getByRole("link", { name: "Horizon payout operation" })).toHaveAttribute(
    "href",
    /\/transactions\/4656e117e325f5cf1c5bcc7669af477182f8707533ed225b8916b42eac254013\/operations$/,
  );
});

test("keeps the guide readable on mobile and links to it from the wallet workspace", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/workspace");
  await page.getByRole("link", { name: "Developer documentation" }).click();
  await expect(page.getByRole("heading", { name: "Developer documentation" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Guide sections" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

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
  await expect(page.getByRole("button", { name: "Copy http 202 response example" })).toBeVisible();

  await contents.getByRole("link", { name: "Read the result" }).click();
  await expect(page).toHaveURL(/\/docs#result$/);
  await expect(page.getByRole("heading", { name: "Read the result" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy settled response example" })).toBeVisible();
  await expect(page.locator("#result pre").filter({ hasText: '"status": "settled"' })).toBeVisible();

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

test("publishes an agent guide and importable payment API description", async ({ page, request }) => {
  await page.goto("/docs#automation");
  await expect(page.getByRole("link", { name: "OpenAPI JSON", exact: true }).first()).toHaveAttribute("href", "/openapi.json");
  await expect(page.getByRole("link", { name: "Plain-text agent guide" })).toHaveAttribute("href", "/llms.txt");
  await expect(page.getByRole("link", { name: "Download the Node example" })).toHaveAttribute("href", "/examples/pay-and-wait.mjs");

  const [openapi, guide, example] = await Promise.all([
    request.get("/openapi.json"),
    request.get("/llms.txt"),
    request.get("/examples/pay-and-wait.mjs"),
  ]);
  expect(openapi.ok()).toBeTruthy();
  const spec = await openapi.json();
  expect(spec.openapi).toMatch(/^3\.1\./);
  expect(spec.paths["/api/v1/payments"].post.responses).toHaveProperty("202");
  expect(spec.paths["/api/v1/payments/{id}"].get.responses).toHaveProperty("200");
  expect(guide.ok()).toBeTruthy();
  expect(await guide.text()).toContain("/openapi.json");
  expect(example.ok()).toBeTruthy();
  expect(await example.text()).toContain("--status");
});

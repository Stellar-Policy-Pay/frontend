import { expect, test } from "@playwright/test";

test("explores a payment stage and opens the wallet workspace", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Put agent spending in focus." })).toBeVisible();
  await page.getByRole("button", { name: "Go to GenLayer review" }).click();
  await expect(page.getByRole("heading", { name: "Review the request." })).toBeVisible();
  await page.getByRole("button", { name: "View stage details" }).click();
  await expect(page.getByRole("dialog", { name: "GenLayer review" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("link", { name: "Open workspace" }).first().click();
  await expect(page).toHaveURL(/\/workspace$/);
  await expect(page.getByRole("main").getByRole("heading", { name: "Agent vaults" })).toBeVisible();
});

test("keeps navigation and the ring controls usable on a small screen", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await page.getByRole("button", { name: "Go to Stellar receipts" }).click();
  await expect(page.getByRole("heading", { name: "Follow the funds." })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

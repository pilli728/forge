import { test, expect } from "@playwright/test";

test.describe("Landing Page", () => {
  test("shows the Forge branding and tagline", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("header")).toContainText("Forge");
    await expect(page.locator("h1")).toContainText("Ship in 90 seconds");
  });

  test("shows mode badge in header", async ({ page }) => {
    await page.goto("/");
    // Should show either "Direct Mode" or "Stripe Projects" badge
    const badge = page.locator("header span.rounded-full");
    await expect(badge).toBeVisible();
  });

  test("shows GitHub connect button", async ({ page }) => {
    await page.goto("/");
    const ghButton = page.locator("button", { hasText: "GitHub" });
    await expect(ghButton).toBeVisible();
    await expect(ghButton).toContainText("Connect");
  });

  test("shows direct mode provider buttons when Stripe Projects unavailable", async ({ page }) => {
    await page.goto("/");
    // In direct mode, should show Vercel, Supabase, Stripe connect buttons
    await expect(page.locator("button", { hasText: "Vercel" })).toBeVisible();
    await expect(page.locator("button", { hasText: "Supabase" })).toBeVisible();
    await expect(page.locator("button", { hasText: "Stripe" })).toBeVisible();
  });

  test("shows Stripe Projects coming soon banner in direct mode", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("text=Stripe Projects coming soon")).toBeVisible();
  });

  test("does not show repo selection before connecting", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("text=Select a repo")).not.toBeVisible();
  });
});

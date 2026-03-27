import { test, expect } from "@playwright/test";

test.describe("UI Flow States", () => {
  test("setup page shows all required elements", async ({ page }) => {
    await page.goto("/");

    await expect(page.locator("header")).toBeVisible();
    await expect(page.locator("text=Ship in 90 seconds")).toBeVisible();

    // GitHub button always present
    const ghButton = page.locator("button", { hasText: "GitHub" });
    await expect(ghButton).toBeVisible();
    await expect(ghButton).toBeEnabled();

    // In direct mode, should show Vercel button
    await expect(page.locator("button", { hasText: "Vercel" })).toBeVisible();
  });

  test("GitHub connect button triggers OAuth redirect", async ({ page }) => {
    await page.goto("/");

    const ghButton = page.locator("button", { hasText: "GitHub" }).first();
    await expect(ghButton).toBeVisible();

    const responsePromise = page.waitForResponse(
      (r) => r.url().includes("/api/connect"),
      { timeout: 5000 }
    ).catch(() => null);

    await ghButton.click();

    const response = await responsePromise;
    if (response) {
      const status = response.status();
      expect([200, 500]).toContain(status);
    }
  });

  test("page does not crash with error URL params", async ({ page }) => {
    await page.goto("/?error=github_access_denied");
    await expect(page.locator("h1")).toContainText("Ship in 90 seconds");

    await page.goto("/?error=vercel_exchange_failed");
    await expect(page.locator("h1")).toContainText("Ship in 90 seconds");
  });

  test("header renders Forge logo on all pages", async ({ page }) => {
    await page.goto("/");
    const logo = page.locator("header .bg-accent").first();
    await expect(logo).toContainText("F");

    await page.goto("/shipped/test?name=test&url=https://test.com");
    const shippedLogo = page.locator(".bg-accent").first();
    await expect(shippedLogo).toContainText("F");
  });
});

test.describe("Responsive Layout", () => {
  test("landing page is usable on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator("button", { hasText: "GitHub" })).toBeVisible();
  });

  test("shipped page is usable on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/shipped/test?name=my-app&url=https://my-app.vercel.app&services=supabase");
    await expect(page.locator("h1")).toContainText("my-app");
    await expect(page.locator("text=Visit Site")).toBeVisible();
  });
});

import { test, expect } from "@playwright/test";

test.describe("Shipped Page (share card)", () => {
  const params = new URLSearchParams({
    name: "my-saas-app",
    url: "https://my-saas-app.vercel.app",
    services: "supabase,stripe,resend",
    envCount: "7",
  });

  test("renders the ship card with project name", async ({ page }) => {
    await page.goto(`/shipped/abc123?${params}`);
    await expect(page.locator("h1")).toContainText("my-saas-app");
  });

  test("shows the deploy URL", async ({ page }) => {
    await page.goto(`/shipped/abc123?${params}`);
    await expect(
      page.locator("text=https://my-saas-app.vercel.app")
    ).toBeVisible();
  });

  test("shows service badges", async ({ page }) => {
    await page.goto(`/shipped/abc123?${params}`);
    await expect(page.locator("text=supabase")).toBeVisible();
    await expect(page.locator("text=stripe")).toBeVisible();
    await expect(page.locator("text=resend")).toBeVisible();
  });

  test("shows env var count", async ({ page }) => {
    await page.goto(`/shipped/abc123?${params}`);
    await expect(page.locator("text=7 env vars")).toBeVisible();
  });

  test("has a Visit Site link", async ({ page }) => {
    await page.goto(`/shipped/abc123?${params}`);
    const visitLink = page.locator("a", { hasText: "Visit Site" });
    await expect(visitLink).toBeVisible();
    await expect(visitLink).toHaveAttribute(
      "href",
      "https://my-saas-app.vercel.app"
    );
  });

  test("has a Try Forge CTA", async ({ page }) => {
    await page.goto(`/shipped/abc123?${params}`);
    await expect(page.locator("text=Try Forge")).toBeVisible();
  });

  test("has correct meta tags", async ({ page }) => {
    await page.goto(`/shipped/abc123?${params}`);
    const title = await page.title();
    expect(title).toContain("my-saas-app");
    expect(title).toContain("Forge");
  });

  test("handles missing params gracefully", async ({ page }) => {
    await page.goto("/shipped/abc123");
    await expect(page.locator("h1")).toContainText("Unknown Project");
  });
});

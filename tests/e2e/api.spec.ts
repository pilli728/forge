import { test, expect } from "@playwright/test";

test.describe("API Routes", () => {
  test("GET /api/session returns connection status with mode", async ({ request }) => {
    const res = await request.get("/api/session");
    expect(res.status()).toBe(200);

    const data = await res.json();
    expect(data).toHaveProperty("mode");
    expect(["direct", "stripe-projects"]).toContain(data.mode);
    expect(data).toHaveProperty("github");
    expect(data).toHaveProperty("vercel");
    expect(data).toHaveProperty("supabase");
    expect(data).toHaveProperty("stripe");
    expect(data).toHaveProperty("stripeCli");
    expect(data.github.connected).toBe(false);
  });

  test("GET /api/connect?service=github returns auth URL or error", async ({ request }) => {
    const res = await request.get("/api/connect?service=github");
    const status = res.status();
    expect([200, 500]).toContain(status);

    if (status === 200) {
      const data = await res.json();
      expect(data).toHaveProperty("url");
      expect(data).toHaveProperty("state");
      expect(data.url).toContain("github.com");
    }
  });

  test("GET /api/connect?service=vercel returns auth URL or error", async ({ request }) => {
    const res = await request.get("/api/connect?service=vercel");
    const status = res.status();
    // 200 if env vars set, 500 if not
    expect([200, 500]).toContain(status);
  });

  test("GET /api/connect?service=invalid returns 400", async ({ request }) => {
    const res = await request.get("/api/connect?service=invalid");
    expect(res.status()).toBe(400);
  });

  test("GET /api/repos without auth returns 401", async ({ request }) => {
    const res = await request.get("/api/repos");
    expect(res.status()).toBe(401);
  });

  test("POST /api/analyze without auth returns 401", async ({ request }) => {
    const res = await request.post("/api/analyze", {
      data: { owner: "test", repo: "test" },
    });
    expect(res.status()).toBe(401);
  });

  test("POST /api/deploy without auth returns 401", async ({ request }) => {
    const res = await request.post("/api/deploy", {
      data: { owner: "test", repo: "test" },
    });
    expect(res.status()).toBe(401);
    const text = await res.text();
    expect(text).toContain("GitHub not connected");
  });
});

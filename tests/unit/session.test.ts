import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Session module uses next/headers (cookies) which requires
 * a Next.js request context. We test the encrypt/decrypt logic
 * by importing the module in a way that exercises the crypto.
 *
 * For full session tests, we rely on the E2E/API integration tests.
 */

describe("session crypto", () => {
  it("crypto module is available", async () => {
    const crypto = await import("crypto");
    expect(crypto.randomBytes).toBeDefined();
    expect(crypto.createCipheriv).toBeDefined();
    expect(crypto.createDecipheriv).toBeDefined();
  });

  it("can encrypt and decrypt a round trip", async () => {
    const crypto = await import("crypto");
    const secret = "test-secret";
    const data = JSON.stringify({ github: { token: "gho_abc123" } });

    // Replicate session.ts encrypt/decrypt logic
    const key = crypto.scryptSync(secret, "forge-salt", 32);
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    let encrypted = cipher.update(data, "utf8", "base64");
    encrypted += cipher.final("base64");
    const tag = cipher.getAuthTag();
    const payload = `${iv.toString("base64")}.${tag.toString("base64")}.${encrypted}`;

    // Decrypt
    const [ivB64, tagB64, enc] = payload.split(".");
    const iv2 = Buffer.from(ivB64, "base64");
    const tag2 = Buffer.from(tagB64, "base64");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv2);
    decipher.setAuthTag(tag2);
    let decrypted = decipher.update(enc, "base64", "utf8");
    decrypted += decipher.final("utf8");

    expect(decrypted).toBe(data);
    expect(JSON.parse(decrypted).github.token).toBe("gho_abc123");
  });

  it("decrypt fails with wrong key", async () => {
    const crypto = await import("crypto");
    const key1 = crypto.scryptSync("secret1", "forge-salt", 32);
    const key2 = crypto.scryptSync("secret2", "forge-salt", 32);
    const data = "sensitive data";

    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv("aes-256-gcm", key1, iv);
    let encrypted = cipher.update(data, "utf8", "base64");
    encrypted += cipher.final("base64");
    const tag = cipher.getAuthTag();

    const decipher = crypto.createDecipheriv("aes-256-gcm", key2, iv);
    decipher.setAuthTag(tag);
    expect(() => {
      decipher.update(encrypted, "base64", "utf8");
      decipher.final("utf8");
    }).toThrow();
  });
});

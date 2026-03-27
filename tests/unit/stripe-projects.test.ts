import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  resolveServiceSlug,
  getSupportedServices,
} from "@/lib/stripe-projects";

describe("stripe-projects", () => {
  describe("resolveServiceSlug", () => {
    it("maps supabase to supabase/postgres", () => {
      expect(resolveServiceSlug("supabase")).toBe("supabase/postgres");
    });

    it("maps stripe to stripe/payments", () => {
      expect(resolveServiceSlug("stripe")).toBe("stripe/payments");
    });

    it("maps vercel to vercel/deploy", () => {
      expect(resolveServiceSlug("vercel")).toBe("vercel/deploy");
    });

    it("maps resend to resend/email", () => {
      expect(resolveServiceSlug("resend")).toBe("resend/email");
    });

    it("maps neon to neon/postgres", () => {
      expect(resolveServiceSlug("neon")).toBe("neon/postgres");
    });

    it("maps clerk to clerk/auth", () => {
      expect(resolveServiceSlug("clerk")).toBe("clerk/auth");
    });

    it("maps posthog to posthog/analytics", () => {
      expect(resolveServiceSlug("posthog")).toBe("posthog/analytics");
    });

    it("maps railway to railway/deploy", () => {
      expect(resolveServiceSlug("railway")).toBe("railway/deploy");
    });

    it("maps turso to turso/database", () => {
      expect(resolveServiceSlug("turso")).toBe("turso/database");
    });

    it("maps planetscale to planetscale/database", () => {
      expect(resolveServiceSlug("planetscale")).toBe("planetscale/database");
    });

    it("maps supabase-auth to supabase/auth", () => {
      expect(resolveServiceSlug("supabase-auth")).toBe("supabase/auth");
    });

    it("returns null for unknown service", () => {
      expect(resolveServiceSlug("unknown-service")).toBeNull();
    });

    it("returns null for empty string", () => {
      expect(resolveServiceSlug("")).toBeNull();
    });
  });

  describe("getSupportedServices", () => {
    it("returns all supported service types", () => {
      const services = getSupportedServices();
      expect(services).toContain("supabase");
      expect(services).toContain("stripe");
      expect(services).toContain("vercel");
      expect(services).toContain("neon");
      expect(services).toContain("clerk");
      expect(services).toContain("resend");
    });

    it("returns an array of strings", () => {
      const services = getSupportedServices();
      expect(Array.isArray(services)).toBe(true);
      services.forEach((s) => expect(typeof s).toBe("string"));
    });

    it("has a slug for every supported service", () => {
      const services = getSupportedServices();
      services.forEach((s) => {
        expect(resolveServiceSlug(s)).not.toBeNull();
      });
    });
  });
});

/**
 * Deployment mode detection.
 *
 * Forge supports two modes:
 * 1. "stripe-projects" — uses `stripe projects` CLI for provisioning (preferred)
 * 2. "direct" — uses individual OAuth + API calls to each provider
 *
 * Auto-detects based on whether Stripe Projects CLI is available.
 */

import { checkCliInstalled, checkAuth } from "./stripe-projects";
import { env } from "./env";

export type DeployMode = "stripe-projects" | "direct";

let cachedMode: DeployMode | null = null;

export async function detectMode(): Promise<DeployMode> {
  if (cachedMode) return cachedMode;

  const cli = await checkCliInstalled();
  if (cli.installed) {
    // Check if `stripe projects` command exists by trying --help
    try {
      const { execFile } = await import("child_process");
      const { promisify } = await import("util");
      const exec = promisify(execFile);
      await exec("stripe", ["projects", "--help"], { timeout: 5000 });
      const authed = await checkAuth();
      if (authed) {
        cachedMode = "stripe-projects";
        return "stripe-projects";
      }
    } catch {
      // stripe projects not available
    }
  }

  cachedMode = "direct";
  return "direct";
}

/**
 * Check which direct-mode providers are configured via env vars.
 */
export function getDirectModeStatus() {
  return {
    vercel: env.vercel.configured(),
    supabase: env.supabase.configured(),
    stripe: env.stripe.configured(),
  };
}

/** Reset cached mode (for testing) */
export function resetModeCache() {
  cachedMode = null;
}

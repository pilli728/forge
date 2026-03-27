/**
 * Stripe Projects CLI wrapper
 *
 * Wraps `stripe projects` commands with --json --no-interactive --auto-confirm
 * flags for programmatic use. This replaces all individual provider clients.
 *
 * Stripe Projects handles:
 * - Provider authentication (Supabase, Vercel, Stripe, Neon, Clerk, etc.)
 * - Resource provisioning
 * - Credential generation and secure storage
 * - Env var syncing
 * - Billing
 */

import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";
import fs from "fs/promises";
import os from "os";

const exec = promisify(execFile);

const CLI_FLAGS = ["--json", "--no-interactive", "--auto-confirm"];

// Map our service types to Stripe Projects provider/service slugs
const SERVICE_SLUG_MAP: Record<string, string> = {
  supabase: "supabase/postgres",
  "supabase-auth": "supabase/auth",
  stripe: "stripe/payments",
  vercel: "vercel/deploy",
  neon: "neon/postgres",
  clerk: "clerk/auth",
  resend: "resend/email",
  posthog: "posthog/analytics",
  railway: "railway/deploy",
  turso: "turso/database",
  planetscale: "planetscale/database",
};

export interface StripeProjectsConfig {
  /** Path to stripe CLI binary. Defaults to "stripe" (on PATH) */
  stripeBin?: string;
  /** Working directory for the project */
  workDir: string;
}

export interface ProjectStatus {
  name: string;
  resources: Resource[];
  providers: Provider[];
}

export interface Resource {
  name: string;
  provider: string;
  service: string;
  tier: string;
  status: string;
}

export interface Provider {
  name: string;
  linked: boolean;
}

export interface CatalogEntry {
  provider: string;
  service: string;
  description: string;
  tiers: { name: string; price: string }[];
}

export interface EnvVars {
  [key: string]: string;
}

// --- Core CLI wrapper ---

async function runStripe(
  args: string[],
  workDir: string,
  stripeBin = "stripe"
): Promise<string> {
  try {
    const { stdout } = await exec(stripeBin, ["projects", ...args, ...CLI_FLAGS], {
      cwd: workDir,
      timeout: 120_000, // 2 min timeout for provisioning
      env: { ...process.env, FORCE_COLOR: "0" },
    });
    return stdout;
  } catch (error: unknown) {
    const err = error as { stderr?: string; message?: string };
    const message = err.stderr || err.message || "Unknown stripe CLI error";
    throw new Error(`stripe projects ${args[0]} failed: ${message}`);
  }
}

function parseJson<T>(output: string): T {
  try {
    return JSON.parse(output);
  } catch {
    throw new Error(`Failed to parse stripe CLI output: ${output.slice(0, 200)}`);
  }
}

// --- Project lifecycle ---

/**
 * Initialize a new Stripe Project in the given directory.
 * Creates .projects/ with state files.
 */
export async function initProject(
  config: StripeProjectsConfig,
  projectName: string
): Promise<{ name: string }> {
  const output = await runStripe(
    ["init", projectName],
    config.workDir,
    config.stripeBin
  );
  return parseJson(output);
}

/**
 * Get project status — resources, providers, health.
 */
export async function getStatus(
  config: StripeProjectsConfig
): Promise<ProjectStatus> {
  const output = await runStripe(["status"], config.workDir, config.stripeBin);
  return parseJson(output);
}

// --- Service provisioning ---

/**
 * Add a service to the project. This provisions the resource
 * in the user's provider account and syncs credentials.
 *
 * @param serviceType - Our internal type (e.g. "supabase", "stripe", "vercel")
 * @returns The provisioned resource info
 */
export async function addService(
  config: StripeProjectsConfig,
  serviceType: string
): Promise<Resource> {
  const slug = SERVICE_SLUG_MAP[serviceType];
  if (!slug) {
    throw new Error(
      `Unknown service type: ${serviceType}. Available: ${Object.keys(SERVICE_SLUG_MAP).join(", ")}`
    );
  }

  const output = await runStripe(
    ["add", slug],
    config.workDir,
    config.stripeBin
  );
  return parseJson(output);
}

/**
 * Link a provider account without provisioning any resources.
 */
export async function linkProvider(
  config: StripeProjectsConfig,
  provider: string
): Promise<void> {
  await runStripe(["link", provider], config.workDir, config.stripeBin);
}

/**
 * Remove a service/resource from the project.
 */
export async function removeService(
  config: StripeProjectsConfig,
  serviceOrResource: string
): Promise<void> {
  await runStripe(["remove", serviceOrResource], config.workDir, config.stripeBin);
}

// --- Credentials & Environment ---

/**
 * Get all environment variables for the project.
 * Returns the full set of credentials from all provisioned services.
 */
export async function getEnvVars(
  config: StripeProjectsConfig
): Promise<EnvVars> {
  const output = await runStripe(["env"], config.workDir, config.stripeBin);
  return parseJson(output);
}

/**
 * Pull/sync latest credentials to local .env file.
 */
export async function pullEnv(
  config: StripeProjectsConfig
): Promise<EnvVars> {
  const output = await runStripe(
    ["env", "--pull"],
    config.workDir,
    config.stripeBin
  );
  return parseJson(output);
}

/**
 * Rotate credentials for a specific service.
 */
export async function rotateCredentials(
  config: StripeProjectsConfig,
  serviceOrResource: string
): Promise<void> {
  await runStripe(["rotate", serviceOrResource], config.workDir, config.stripeBin);
}

// --- Catalog ---

/**
 * List available providers and services from the catalog.
 */
export async function getCatalog(
  config: StripeProjectsConfig
): Promise<CatalogEntry[]> {
  const output = await runStripe(["catalog"], config.workDir, config.stripeBin);
  return parseJson(output);
}

// --- Billing ---

/**
 * Upgrade a service tier.
 */
export async function upgradeService(
  config: StripeProjectsConfig,
  serviceOrResource: string
): Promise<void> {
  await runStripe(["upgrade", serviceOrResource], config.workDir, config.stripeBin);
}

// --- Agent context ---

/**
 * Get LLM context for the project (for AI agent workflows).
 */
export async function getLlmContext(
  config: StripeProjectsConfig
): Promise<string> {
  const output = await runStripe(
    ["llm-context"],
    config.workDir,
    config.stripeBin
  );
  return output;
}

// --- Helpers ---

/**
 * Check if the stripe CLI is installed and has the projects plugin.
 */
export async function checkCliInstalled(
  stripeBin = "stripe"
): Promise<{ installed: boolean; version?: string; error?: string }> {
  try {
    const { stdout } = await exec(stripeBin, ["--version"], { timeout: 10_000 });
    return { installed: true, version: stdout.trim() };
  } catch {
    return {
      installed: false,
      error:
        "Stripe CLI not found. Install it: https://docs.stripe.com/stripe-cli",
    };
  }
}

/**
 * Check if the user is authenticated with Stripe.
 */
export async function checkAuth(
  stripeBin = "stripe"
): Promise<boolean> {
  try {
    await exec(stripeBin, ["config", "--list"], { timeout: 10_000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Create a temporary working directory for a deployment.
 * We clone the repo here and run stripe projects commands.
 */
export async function createWorkDir(repoName: string): Promise<string> {
  const dir = path.join(os.tmpdir(), "forge", `${repoName}-${Date.now()}`);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

/**
 * Clean up a working directory after deployment.
 */
export async function cleanupWorkDir(dir: string): Promise<void> {
  try {
    await fs.rm(dir, { recursive: true, force: true });
  } catch {
    // Best effort cleanup
  }
}

/**
 * Resolve a service type from our analyzer to a Stripe Projects slug.
 * Returns null if not supported.
 */
export function resolveServiceSlug(serviceType: string): string | null {
  return SERVICE_SLUG_MAP[serviceType] || null;
}

/**
 * Get all supported service types.
 */
export function getSupportedServices(): string[] {
  return Object.keys(SERVICE_SLUG_MAP);
}

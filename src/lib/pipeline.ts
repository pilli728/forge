/**
 * Deploy Pipeline — dual mode
 *
 * Auto-detects whether to use Stripe Projects CLI or direct provider APIs.
 * Both paths follow the same step sequence:
 * 1. Analyze repo
 * 2. Provision services
 * 3. Inject env vars
 * 4. Deploy to Vercel
 * 5. Wait for live URL
 */

import { analyzeRepo, type AnalysisResult, type RepoFiles } from "./analyzer";
import { readRepoForAnalysis } from "./providers/github";
import { detectMode, type DeployMode } from "./mode";

// Stripe Projects imports
import * as sp from "./stripe-projects";

// Direct mode imports
import * as vercel from "./providers/vercel";
import * as supabase from "./providers/supabase";
import { getStripeEnvVars } from "./providers/stripe";
import { getResendEnvVars } from "./providers/resend";

import { execFile } from "child_process";
import { promisify } from "util";

const exec = promisify(execFile);

export type PipelineStep =
  | "detecting_mode"
  | "cloning"
  | "analyzing"
  | "initializing"
  | "provisioning"
  | "syncing_env"
  | "creating_project"
  | "injecting_env_vars"
  | "deploying"
  | "waiting_for_deploy"
  | "complete"
  | "error";

export interface PipelineEvent {
  step: PipelineStep;
  message: string;
  progress: number;
  data?: Record<string, unknown>;
}

export interface PipelineInput {
  githubToken: string;
  repoOwner: string;
  repoName: string;
  repoBranch?: string;

  // Direct mode tokens (optional — not needed for Stripe Projects mode)
  vercelToken?: string;
  vercelTeamId?: string | null;
  supabaseToken?: string;
  supabaseOrgId?: string;
  stripeAccessToken?: string;
  stripePublishableKey?: string;
  resendApiKey?: string;
}

export interface PipelineResult {
  success: boolean;
  mode: DeployMode;
  deployUrl?: string;
  analysis?: AnalysisResult;
  error?: string;
  servicesProvisioned?: string[];
  envVarsInjected?: string[];
}

export async function runPipeline(
  input: PipelineInput,
  onProgress: (event: PipelineEvent) => void
): Promise<PipelineResult> {
  // Detect mode
  onProgress({ step: "detecting_mode", message: "Detecting deploy mode...", progress: 2 });
  const mode = await detectMode();
  onProgress({
    step: "detecting_mode",
    message: `Using ${mode === "stripe-projects" ? "Stripe Projects" : "direct provider"} mode`,
    progress: 3,
    data: { mode },
  });

  if (mode === "stripe-projects") {
    return runStripeProjectsPipeline(input, onProgress);
  } else {
    return runDirectPipeline(input, onProgress);
  }
}

// ==========================================
// Stripe Projects Pipeline
// ==========================================

async function runStripeProjectsPipeline(
  input: PipelineInput,
  onProgress: (event: PipelineEvent) => void
): Promise<PipelineResult> {
  let workDir: string | null = null;

  try {
    // Clone
    onProgress({ step: "cloning", message: "Cloning your repository...", progress: 5 });

    workDir = await sp.createWorkDir(input.repoName);
    const cloneUrl = `https://x-access-token:${input.githubToken}@github.com/${input.repoOwner}/${input.repoName}.git`;
    const branch = input.repoBranch || "main";

    await exec("git", ["clone", "--depth", "1", "--branch", branch, cloneUrl, workDir], {
      timeout: 60_000,
    });

    // Analyze
    onProgress({ step: "analyzing", message: "Scanning your codebase...", progress: 12 });

    const repoFiles: RepoFiles = await readRepoForAnalysis(
      input.githubToken, input.repoOwner, input.repoName, branch
    );
    const analysis = analyzeRepo(repoFiles);
    const detectedServices = analysis.services.map((s) => s.type);

    onProgress({
      step: "analyzing",
      message: `Detected: ${analysis.stack} with ${detectedServices.join(", ") || "no extra services"}`,
      progress: 20,
      data: { stack: analysis.stack, services: detectedServices },
    });

    // Init Stripe Project
    onProgress({ step: "initializing", message: "Initializing Stripe Project...", progress: 25 });
    const config: sp.StripeProjectsConfig = { workDir };
    const projectName = `forge-${input.repoName}`;
    await sp.initProject(config, projectName);

    // Provision services
    const provisionedServices: string[] = [];
    const servicesToProvision = detectedServices.filter((s) => sp.resolveServiceSlug(s) !== null);
    const total = servicesToProvision.length + 1;

    for (let i = 0; i < servicesToProvision.length; i++) {
      const svc = servicesToProvision[i];
      onProgress({
        step: "provisioning",
        message: `Provisioning ${svc}... (${i + 1}/${total})`,
        progress: 30 + ((i / total) * 35),
      });
      try {
        await sp.addService(config, svc);
        provisionedServices.push(svc);
      } catch (err) {
        onProgress({
          step: "provisioning",
          message: `Warning: ${svc} skipped — ${err instanceof Error ? err.message : err}`,
          progress: 30 + ((i / total) * 35),
        });
      }
    }

    // Add Vercel
    onProgress({ step: "deploying", message: "Adding Vercel deployment...", progress: 70 });
    await sp.addService(config, "vercel");
    provisionedServices.push("vercel");

    // Sync env
    onProgress({ step: "syncing_env", message: "Syncing environment variables...", progress: 80 });
    let envVars: sp.EnvVars = {};
    try { envVars = await sp.pullEnv(config); } catch {
      try { envVars = await sp.getEnvVars(config); } catch { /* continue */ }
    }

    // Wait for deploy
    onProgress({ step: "waiting_for_deploy", message: "Waiting for deployment...", progress: 88 });
    const deployUrl = await pollForDeployUrl(config, projectName);

    onProgress({ step: "complete", message: "Your app is live!", progress: 100, data: { url: deployUrl } });

    sp.cleanupWorkDir(workDir).catch(() => {});
    return {
      success: true, mode: "stripe-projects", deployUrl, analysis,
      servicesProvisioned: provisionedServices, envVarsInjected: Object.keys(envVars),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    onProgress({ step: "error", message, progress: 0 });
    if (workDir) sp.cleanupWorkDir(workDir).catch(() => {});
    return { success: false, mode: "stripe-projects", error: message };
  }
}

async function pollForDeployUrl(config: sp.StripeProjectsConfig, projectName: string): Promise<string> {
  const maxWait = 300_000;
  const start = Date.now();

  while (Date.now() - start < maxWait) {
    try {
      const status = await sp.getStatus(config);
      const vercelResource = status.resources?.find((r) => r.provider === "vercel");
      if (vercelResource?.status === "active" || vercelResource?.status === "ready") {
        const freshEnv = await sp.getEnvVars(config);
        return freshEnv["VERCEL_URL"] || freshEnv["DEPLOYMENT_URL"] || `https://${projectName}.vercel.app`;
      }
    } catch { /* keep polling */ }
    await new Promise((r) => setTimeout(r, 5000));
  }

  return `https://${projectName}.vercel.app`;
}

// ==========================================
// Direct Provider Pipeline
// ==========================================

async function runDirectPipeline(
  input: PipelineInput,
  onProgress: (event: PipelineEvent) => void
): Promise<PipelineResult> {
  try {
    // Analyze
    onProgress({ step: "analyzing", message: "Scanning your codebase...", progress: 5 });

    const repoFiles: RepoFiles = await readRepoForAnalysis(
      input.githubToken, input.repoOwner, input.repoName, input.repoBranch
    );
    const analysis = analyzeRepo(repoFiles);

    onProgress({
      step: "analyzing",
      message: `Detected: ${analysis.stack} with ${analysis.services.map((s) => s.type).join(", ")}`,
      progress: 15,
      data: { stack: analysis.stack, services: analysis.services.map((s) => s.type) },
    });

    if (!analysis.supported) {
      throw new Error(analysis.unsupportedReason || "Unsupported stack");
    }

    // Provision services + collect env vars
    const envVarsToInject: Record<string, string> = {};
    const provisionedServices: string[] = [];
    const hasSupabase = analysis.services.some((s) => s.type === "supabase");
    const hasStripe = analysis.services.some((s) => s.type === "stripe");
    const hasResend = analysis.services.some((s) => s.type === "resend");

    // Supabase
    if (hasSupabase && input.supabaseToken && input.supabaseOrgId) {
      onProgress({ step: "provisioning", message: "Creating your database...", progress: 20 });
      const sbProject = await supabase.createProject(input.supabaseToken, {
        name: `forge-${input.repoName}-${Date.now().toString(36)}`,
        organizationId: input.supabaseOrgId,
      });

      onProgress({ step: "provisioning", message: "Waiting for database (~60s)...", progress: 30 });
      await supabase.waitForProjectReady(input.supabaseToken, sbProject.id, (status) => {
        onProgress({ step: "provisioning", message: `Database: ${status}`, progress: 40 });
      });

      const creds = await supabase.getProjectCredentials(input.supabaseToken, sbProject.id);
      envVarsToInject["NEXT_PUBLIC_SUPABASE_URL"] = creds.projectUrl;
      envVarsToInject["NEXT_PUBLIC_SUPABASE_ANON_KEY"] = creds.anonKey;
      envVarsToInject["SUPABASE_SERVICE_ROLE_KEY"] = creds.serviceRoleKey;
      envVarsToInject["DATABASE_URL"] = creds.databaseUrl;
      provisionedServices.push("supabase");
    }

    // Stripe
    if (hasStripe && input.stripeAccessToken && input.stripePublishableKey) {
      onProgress({ step: "provisioning", message: "Configuring Stripe...", progress: 55 });
      Object.assign(envVarsToInject, getStripeEnvVars({
        access_token: input.stripeAccessToken,
        stripe_publishable_key: input.stripePublishableKey,
      }));
      provisionedServices.push("stripe");
    }

    // Resend
    if (hasResend && input.resendApiKey) {
      Object.assign(envVarsToInject, getResendEnvVars(input.resendApiKey));
      provisionedServices.push("resend");
    }

    // Create Vercel project
    if (!input.vercelToken) {
      throw new Error("Vercel not connected. Connect Vercel to deploy.");
    }

    onProgress({ step: "creating_project", message: "Setting up Vercel project...", progress: 60 });
    const vercelProject = await vercel.createProject(input.vercelToken, {
      name: input.repoName,
      githubRepo: `${input.repoOwner}/${input.repoName}`,
      teamId: input.vercelTeamId,
    });

    // Inject env vars
    if (Object.keys(envVarsToInject).length > 0) {
      onProgress({
        step: "injecting_env_vars",
        message: `Injecting ${Object.keys(envVarsToInject).length} environment variables...`,
        progress: 70,
        data: { envVars: Object.keys(envVarsToInject) },
      });
      await vercel.setEnvironmentVariables(
        input.vercelToken, vercelProject.id, envVarsToInject, input.vercelTeamId
      );
    }

    // Deploy
    onProgress({ step: "deploying", message: "Triggering deployment...", progress: 80 });
    const deployment = await vercel.triggerDeployment(input.vercelToken, vercelProject.id, {
      ref: input.repoBranch, teamId: input.vercelTeamId,
    });

    // Wait for deploy
    onProgress({ step: "waiting_for_deploy", message: "Building your app...", progress: 85 });
    const maxWait = 300_000;
    const start = Date.now();

    while (Date.now() - start < maxWait) {
      const status = await vercel.getDeploymentStatus(
        input.vercelToken, deployment.id, input.vercelTeamId
      );

      if (status.readyState === "READY") {
        onProgress({ step: "complete", message: "Your app is live!", progress: 100, data: { url: status.url } });
        return {
          success: true, mode: "direct", deployUrl: status.url, analysis,
          servicesProvisioned: provisionedServices, envVarsInjected: Object.keys(envVarsToInject),
        };
      }

      if (status.readyState === "ERROR" || status.readyState === "CANCELED") {
        throw new Error(status.errorMessage || `Deployment ${status.readyState.toLowerCase()}`);
      }

      onProgress({
        step: "waiting_for_deploy",
        message: `Build status: ${status.readyState}`,
        progress: Math.min(95, 85 + ((Date.now() - start) / maxWait) * 10),
      });

      await new Promise((r) => setTimeout(r, 5000));
    }

    throw new Error("Deployment timed out after 5 minutes");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    onProgress({ step: "error", message, progress: 0 });
    return { success: false, mode: "direct", error: message };
  }
}

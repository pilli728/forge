/**
 * Vercel provider - OAuth + project management + deployments
 */

import { env } from "../env";

const VERCEL_API = "https://api.vercel.com";

// --- OAuth ---

export function getVercelAuthUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: env.vercel.clientId(),
    redirect_uri: `${env.appUrl()}/api/auth/vercel`,
    scope: "user project deployment",
    state,
  });
  return `https://vercel.com/integrations/${env.vercel.clientId()}/new?${params}`;
}

export async function exchangeVercelCode(code: string): Promise<{
  access_token: string;
  team_id: string | null;
}> {
  const res = await fetch(`${VERCEL_API}/v2/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.vercel.clientId(),
      client_secret: env.vercel.clientSecret(),
      code,
      redirect_uri: `${env.appUrl()}/api/auth/vercel`,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(`Vercel OAuth error: ${JSON.stringify(data)}`);
  }

  return {
    access_token: data.access_token,
    team_id: data.team_id || null,
  };
}

// --- Project Management ---

export interface VercelProject {
  id: string;
  name: string;
  url: string;
}

export async function createProject(
  token: string,
  opts: {
    name: string;
    githubRepo: string;
    teamId?: string | null;
    framework?: string;
  }
): Promise<VercelProject> {
  const body: Record<string, unknown> = {
    name: opts.name,
    framework: opts.framework || "nextjs",
    gitRepository: {
      type: "github",
      repo: opts.githubRepo,
    },
  };

  const params = opts.teamId ? `?teamId=${opts.teamId}` : "";

  const res = await fetch(`${VERCEL_API}/v10/projects${params}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(`Failed to create Vercel project: ${JSON.stringify(data)}`);
  }

  return {
    id: data.id,
    name: data.name,
    url: `https://${data.name}.vercel.app`,
  };
}

export async function setEnvironmentVariables(
  token: string,
  projectId: string,
  envVars: Record<string, string>,
  teamId?: string | null
): Promise<void> {
  const params = teamId ? `?teamId=${teamId}` : "";

  const envArray = Object.entries(envVars).map(([key, value]) => ({
    key,
    value,
    target: ["production", "preview", "development"],
    type: key.startsWith("NEXT_PUBLIC_") ? "plain" : "encrypted",
  }));

  const res = await fetch(
    `${VERCEL_API}/v10/projects/${projectId}/env${params}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(envArray),
    }
  );

  if (!res.ok) {
    const data = await res.json();
    throw new Error(`Failed to set env vars: ${JSON.stringify(data)}`);
  }
}

export async function triggerDeployment(
  token: string,
  projectId: string,
  opts: { ref?: string; teamId?: string | null } = {}
): Promise<{ id: string; url: string; readyState: string }> {
  const params = opts.teamId ? `?teamId=${opts.teamId}` : "";

  const res = await fetch(`${VERCEL_API}/v13/deployments${params}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: projectId,
      project: projectId,
      target: "production",
      gitSource: opts.ref ? { type: "github", ref: opts.ref } : undefined,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(`Failed to trigger deployment: ${JSON.stringify(data)}`);
  }

  return { id: data.id, url: `https://${data.url}`, readyState: data.readyState };
}

export async function getDeploymentStatus(
  token: string,
  deploymentId: string,
  teamId?: string | null
): Promise<{
  readyState: "QUEUED" | "BUILDING" | "READY" | "ERROR" | "CANCELED";
  url: string;
  errorMessage?: string;
}> {
  const params = teamId ? `?teamId=${teamId}` : "";
  const res = await fetch(
    `${VERCEL_API}/v13/deployments/${deploymentId}${params}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );

  const data = await res.json();
  return {
    readyState: data.readyState,
    url: `https://${data.url}`,
    errorMessage: data.errorMessage,
  };
}

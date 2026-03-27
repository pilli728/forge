/**
 * Supabase provider - OAuth + project provisioning
 */

import { env } from "../env";

const SUPABASE_API = "https://api.supabase.com";

// --- OAuth ---

export function getSupabaseAuthUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: env.supabase.clientId(),
    redirect_uri: `${env.appUrl()}/api/auth/supabase`,
    response_type: "code",
    state,
  });
  return `${SUPABASE_API}/v1/oauth/authorize?${params}`;
}

export async function exchangeSupabaseCode(code: string): Promise<{
  access_token: string;
  refresh_token: string;
}> {
  const res = await fetch(`${SUPABASE_API}/v1/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: env.supabase.clientId(),
      client_secret: env.supabase.clientSecret(),
      redirect_uri: `${env.appUrl()}/api/auth/supabase`,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(`Supabase OAuth error: ${JSON.stringify(data)}`);
  }

  return { access_token: data.access_token, refresh_token: data.refresh_token };
}

// --- Organizations ---

export interface SupabaseOrg {
  id: string;
  name: string;
}

export async function listOrganizations(token: string): Promise<SupabaseOrg[]> {
  const res = await fetch(`${SUPABASE_API}/v1/organizations`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  return data.map((org: Record<string, unknown>) => ({
    id: org.id,
    name: org.name,
  }));
}

// --- Project Provisioning ---

export interface SupabaseProjectCredentials {
  projectUrl: string;
  anonKey: string;
  serviceRoleKey: string;
  databaseUrl: string;
}

export async function createProject(
  token: string,
  opts: { name: string; organizationId: string; region?: string }
): Promise<{ id: string; name: string; status: string }> {
  const dbPassword = generatePassword();

  const res = await fetch(`${SUPABASE_API}/v1/projects`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: opts.name,
      organization_id: opts.organizationId,
      region: opts.region || "us-east-1",
      db_pass: dbPassword,
      plan: "free",
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(`Failed to create Supabase project: ${JSON.stringify(data)}`);
  }

  return { id: data.id, name: data.name, status: data.status };
}

export async function waitForProjectReady(
  token: string,
  projectId: string,
  onProgress?: (status: string) => void,
  maxWaitMs = 180_000
): Promise<void> {
  const start = Date.now();
  let delay = 3000;

  while (Date.now() - start < maxWaitMs) {
    const res = await fetch(`${SUPABASE_API}/v1/projects/${projectId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();

    if (data.status === "ACTIVE_HEALTHY") return;

    onProgress?.(`Supabase project status: ${data.status}`);
    await new Promise((resolve) => setTimeout(resolve, delay));
    delay = Math.min(delay * 1.2, 10_000);
  }

  throw new Error("Supabase project did not become ready within timeout");
}

export async function getProjectCredentials(
  token: string,
  projectId: string
): Promise<SupabaseProjectCredentials> {
  const keysRes = await fetch(
    `${SUPABASE_API}/v1/projects/${projectId}/api-keys`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const keys = await keysRes.json();

  const anonKey = keys.find((k: Record<string, string>) => k.name === "anon")?.api_key || "";
  const serviceRoleKey = keys.find((k: Record<string, string>) => k.name === "service_role")?.api_key || "";

  return {
    projectUrl: `https://${projectId}.supabase.co`,
    anonKey,
    serviceRoleKey,
    databaseUrl: `postgresql://postgres.[ref]:postgres@db.${projectId}.supabase.co:5432/postgres`,
  };
}

function generatePassword(length = 32): string {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*";
  const array = new Uint8Array(length);
  crypto.getRandomValues(array);
  return Array.from(array, (byte) => chars[byte % chars.length]).join("");
}

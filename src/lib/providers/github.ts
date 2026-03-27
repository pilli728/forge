/**
 * GitHub provider - OAuth + repo access
 *
 * Handles:
 * - OAuth flow for connecting user's GitHub account
 * - Listing user repos
 * - Reading repo file contents for analysis
 */

import { env } from "../env";

const GITHUB_API = "https://api.github.com";
const GITHUB_OAUTH = "https://github.com/login/oauth";

// --- OAuth ---

export function getGitHubAuthUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: env.github.clientId(),
    redirect_uri: `${env.appUrl()}/api/auth/github`,
    scope: "repo read:user",
    state,
  });
  return `${GITHUB_OAUTH}/authorize?${params}`;
}

export async function exchangeGitHubCode(code: string): Promise<string> {
  const res = await fetch(`${GITHUB_OAUTH}/access_token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      client_id: env.github.clientId(),
      client_secret: env.github.clientSecret(),
      code,
    }),
  });

  const data = await res.json();
  if (data.error) {
    throw new Error(`GitHub OAuth error: ${data.error_description || data.error}`);
  }
  return data.access_token;
}

// --- Repo Access ---

export interface GitHubRepo {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  default_branch: string;
  html_url: string;
}

export async function listUserRepos(token: string): Promise<GitHubRepo[]> {
  const repos: GitHubRepo[] = [];
  let page = 1;

  while (page <= 5) {
    // Cap at 5 pages (150 repos)
    const res = await fetch(
      `${GITHUB_API}/user/repos?sort=updated&per_page=30&page=${page}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) break;
    repos.push(
      ...data.map((r: Record<string, unknown>) => ({
        id: r.id as number,
        name: r.name as string,
        full_name: r.full_name as string,
        private: r.private as boolean,
        default_branch: r.default_branch as string,
        html_url: r.html_url as string,
      }))
    );
    page++;
  }

  return repos;
}

export interface GitHubUser {
  login: string;
  id: number;
  avatar_url: string;
  name: string | null;
}

export async function getGitHubUser(token: string): Promise<GitHubUser> {
  const res = await fetch(`${GITHUB_API}/user`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.json();
}

/**
 * Read files from a repo that are relevant for analysis.
 * Returns a map of { path: content } for the analyzer.
 *
 * We read:
 * - package.json / requirements.txt (stack detection)
 * - All .ts/.tsx/.js/.jsx files in src/ and app/ (env var detection)
 * - .env.example / .env.local.example (declared vars)
 * - next.config.* (framework config)
 */
export async function readRepoForAnalysis(
  token: string,
  owner: string,
  repo: string,
  branch?: string
): Promise<Record<string, string>> {
  const ref = branch || "main";
  const files: Record<string, string> = {};

  // First, get the repo tree recursively
  const treeRes = await fetch(
    `${GITHUB_API}/repos/${owner}/${repo}/git/trees/${ref}?recursive=1`,
    { headers: { Authorization: `Bearer ${token}` } }
  );

  if (!treeRes.ok) {
    throw new Error(`Failed to read repo tree: ${treeRes.statusText}`);
  }

  const tree = await treeRes.json();
  const relevantFiles: string[] = [];

  for (const item of tree.tree || []) {
    if (item.type !== "blob") continue;
    const path: string = item.path;

    // Skip obvious non-relevant paths
    if (
      path.includes("node_modules/") ||
      path.includes(".next/") ||
      path.includes(".git/") ||
      path.includes("dist/") ||
      path.includes("build/")
    ) {
      continue;
    }

    // Include relevant files
    if (
      path === "package.json" ||
      path === "requirements.txt" ||
      path === "pyproject.toml" ||
      path.startsWith("next.config") ||
      path === ".env.example" ||
      path === ".env.local.example" ||
      path === ".env.template" ||
      path === "prisma/schema.prisma" ||
      path === "drizzle.config.ts" ||
      // Source files (limit depth to avoid huge repos)
      (/\.(ts|tsx|js|jsx|mjs)$/.test(path) && path.split("/").length <= 5)
    ) {
      relevantFiles.push(path);
    }
  }

  // Read files in parallel (batch of 10 at a time)
  const batchSize = 10;
  for (let i = 0; i < relevantFiles.length; i += batchSize) {
    const batch = relevantFiles.slice(i, i + batchSize);
    const results = await Promise.all(
      batch.map(async (path) => {
        try {
          const res = await fetch(
            `${GITHUB_API}/repos/${owner}/${repo}/contents/${path}?ref=${ref}`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
                Accept: "application/vnd.github.v3.raw",
              },
            }
          );
          if (!res.ok) return null;
          const content = await res.text();
          return { path, content };
        } catch {
          return null;
        }
      })
    );

    for (const result of results) {
      if (result) {
        files[result.path] = result.content;
      }
    }
  }

  return files;
}

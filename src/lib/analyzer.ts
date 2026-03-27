/**
 * Static analyzer for detecting stack, services, and required env vars
 * from a GitHub repository's file contents.
 *
 * Step 1 of the Forge pipeline:
 * 1. Detect stack from package.json / requirements.txt
 * 2. Detect env var references (process.env.X, os.environ, etc.)
 * 3. Map env vars to services (Supabase, Stripe, Resend, etc.)
 */

export type Stack = "nextjs" | "react" | "node" | "python" | "unknown";

export type ServiceType = "supabase" | "stripe" | "resend" | "vercel" | "unknown";

export interface DetectedService {
  type: ServiceType;
  confidence: "high" | "medium" | "low";
  reason: string; // e.g. "found @supabase/supabase-js in package.json"
  requiredEnvVars: string[];
}

export interface AnalysisResult {
  stack: Stack;
  framework: string | null; // e.g. "next" version
  services: DetectedService[];
  envVars: EnvVarReference[];
  supported: boolean; // true if we can deploy this
  unsupportedReason?: string;
}

export interface EnvVarReference {
  name: string;
  file: string;
  line: number;
  service: ServiceType | null; // which service this belongs to
}

// Known env var → service mappings
const ENV_VAR_SERVICE_MAP: Record<string, ServiceType> = {
  // Supabase
  NEXT_PUBLIC_SUPABASE_URL: "supabase",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "supabase",
  SUPABASE_URL: "supabase",
  SUPABASE_ANON_KEY: "supabase",
  SUPABASE_SERVICE_ROLE_KEY: "supabase",
  DATABASE_URL: "supabase", // assume Supabase for our supported stack
  DIRECT_URL: "supabase",

  // Stripe
  STRIPE_SECRET_KEY: "stripe",
  STRIPE_PUBLISHABLE_KEY: "stripe",
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "stripe",
  STRIPE_WEBHOOK_SECRET: "stripe",

  // Resend
  RESEND_API_KEY: "resend",
};

// Known package → service mappings
const PACKAGE_SERVICE_MAP: Record<string, { type: ServiceType; envVars: string[] }> = {
  "@supabase/supabase-js": {
    type: "supabase",
    envVars: ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"],
  },
  "@supabase/ssr": {
    type: "supabase",
    envVars: ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"],
  },
  "@supabase/auth-helpers-nextjs": {
    type: "supabase",
    envVars: ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"],
  },
  stripe: {
    type: "stripe",
    envVars: ["STRIPE_SECRET_KEY"],
  },
  "@stripe/stripe-js": {
    type: "stripe",
    envVars: ["NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY"],
  },
  resend: {
    type: "resend",
    envVars: ["RESEND_API_KEY"],
  },
};

/**
 * Repo files are passed as a map of { path: content }
 * This avoids coupling the analyzer to GitHub's API.
 */
export interface RepoFiles {
  [path: string]: string;
}

export function analyzeRepo(files: RepoFiles): AnalysisResult {
  const stack = detectStack(files);
  const envVars = detectEnvVars(files);
  const packageServices = detectServicesFromPackages(files);
  const envServices = detectServicesFromEnvVars(envVars);

  // Merge and deduplicate services
  const serviceMap = new Map<ServiceType, DetectedService>();

  for (const svc of [...packageServices, ...envServices]) {
    const existing = serviceMap.get(svc.type);
    if (!existing || svc.confidence === "high") {
      serviceMap.set(svc.type, {
        ...svc,
        requiredEnvVars: [
          ...new Set([...(existing?.requiredEnvVars || []), ...svc.requiredEnvVars]),
        ],
      });
    }
  }

  const services = Array.from(serviceMap.values());
  const supported = stack === "nextjs";

  return {
    stack,
    framework: stack === "nextjs" ? getNextVersion(files) : null,
    services,
    envVars,
    supported,
    unsupportedReason: supported
      ? undefined
      : `Forge currently supports Next.js projects only. Detected: ${stack}`,
  };
}

function detectStack(files: RepoFiles): Stack {
  const packageJson = files["package.json"];
  if (!packageJson) {
    // Check for Python
    if (files["requirements.txt"] || files["pyproject.toml"]) {
      return "python";
    }
    return "unknown";
  }

  try {
    const pkg = JSON.parse(packageJson);
    const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };

    if (allDeps["next"]) return "nextjs";
    if (allDeps["react"]) return "react";
    if (allDeps["express"] || allDeps["fastify"]) return "node";
    return "node"; // has package.json, assume node
  } catch {
    return "unknown";
  }
}

function getNextVersion(files: RepoFiles): string | null {
  try {
    const pkg = JSON.parse(files["package.json"]);
    return pkg.dependencies?.next || pkg.devDependencies?.next || null;
  } catch {
    return null;
  }
}

function detectEnvVars(files: RepoFiles): EnvVarReference[] {
  const envVars: EnvVarReference[] = [];
  const envVarPattern = /process\.env\.([A-Z_][A-Z0-9_]*)/g;
  const envVarBracketPattern = /process\.env\[['"]([A-Z_][A-Z0-9_]*)['"]\]/g;

  for (const [path, content] of Object.entries(files)) {
    // Skip node_modules, .next, etc.
    if (
      path.includes("node_modules") ||
      path.includes(".next") ||
      path.includes(".git/")
    ) {
      continue;
    }

    // Only scan source files
    if (
      !path.endsWith(".ts") &&
      !path.endsWith(".tsx") &&
      !path.endsWith(".js") &&
      !path.endsWith(".jsx") &&
      !path.endsWith(".mjs") &&
      !path.endsWith(".env.example") &&
      !path.endsWith(".env.local.example")
    ) {
      continue;
    }

    const lines = content.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      for (const pattern of [envVarPattern, envVarBracketPattern]) {
        pattern.lastIndex = 0;
        let match;
        while ((match = pattern.exec(line)) !== null) {
          const name = match[1];
          envVars.push({
            name,
            file: path,
            line: i + 1,
            service: ENV_VAR_SERVICE_MAP[name] || null,
          });
        }
      }
    }
  }

  // Also check .env.example / .env.local.example for declared vars
  for (const envFile of [".env.example", ".env.local.example", ".env.template"]) {
    const content = files[envFile];
    if (!content) continue;

    const lines = content.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith("#")) continue;
      const eqIndex = line.indexOf("=");
      if (eqIndex === -1) continue;
      const name = line.substring(0, eqIndex).trim();
      if (/^[A-Z_][A-Z0-9_]*$/.test(name)) {
        // Only add if not already found in source files
        if (!envVars.some((v) => v.name === name)) {
          envVars.push({
            name,
            file: envFile,
            line: i + 1,
            service: ENV_VAR_SERVICE_MAP[name] || null,
          });
        }
      }
    }
  }

  return envVars;
}

function detectServicesFromPackages(files: RepoFiles): DetectedService[] {
  const packageJson = files["package.json"];
  if (!packageJson) return [];

  try {
    const pkg = JSON.parse(packageJson);
    const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
    const services: DetectedService[] = [];

    for (const [pkgName, mapping] of Object.entries(PACKAGE_SERVICE_MAP)) {
      if (allDeps[pkgName]) {
        services.push({
          type: mapping.type,
          confidence: "high",
          reason: `Found ${pkgName} in package.json`,
          requiredEnvVars: mapping.envVars,
        });
      }
    }

    return services;
  } catch {
    return [];
  }
}

function detectServicesFromEnvVars(envVars: EnvVarReference[]): DetectedService[] {
  const serviceEnvVars = new Map<ServiceType, string[]>();

  for (const ref of envVars) {
    if (ref.service) {
      const existing = serviceEnvVars.get(ref.service) || [];
      if (!existing.includes(ref.name)) {
        existing.push(ref.name);
      }
      serviceEnvVars.set(ref.service, existing);
    }
  }

  return Array.from(serviceEnvVars.entries()).map(([type, vars]) => ({
    type,
    confidence: "medium" as const,
    reason: `Found env var references: ${vars.join(", ")}`,
    requiredEnvVars: vars,
  }));
}

/**
 * Given analysis results, return the list of all env vars that
 * Forge needs to provision/inject for a successful deployment.
 */
export function getRequiredEnvVars(analysis: AnalysisResult): string[] {
  const vars = new Set<string>();

  for (const service of analysis.services) {
    for (const v of service.requiredEnvVars) {
      vars.add(v);
    }
  }

  // Also include any env vars found in code that aren't mapped to a service
  for (const ref of analysis.envVars) {
    vars.add(ref.name);
  }

  return Array.from(vars);
}

// Centralized env var access — supports both direct mode and Stripe Projects mode

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function optional(name: string, fallback = ""): string {
  return process.env[name] || fallback;
}

export const env = {
  appUrl: () => optional("NEXT_PUBLIC_APP_URL", "http://localhost:3000"),
  nextAuthSecret: () => required("NEXTAUTH_SECRET"),

  github: {
    clientId: () => required("GITHUB_CLIENT_ID"),
    clientSecret: () => required("GITHUB_CLIENT_SECRET"),
  },

  // Direct mode providers (optional — not needed if using Stripe Projects)
  vercel: {
    clientId: () => optional("VERCEL_CLIENT_ID"),
    clientSecret: () => optional("VERCEL_CLIENT_SECRET"),
    configured: () => !!process.env.VERCEL_CLIENT_ID && !!process.env.VERCEL_CLIENT_SECRET,
  },

  supabase: {
    clientId: () => optional("SUPABASE_CLIENT_ID"),
    clientSecret: () => optional("SUPABASE_CLIENT_SECRET"),
    configured: () => !!process.env.SUPABASE_CLIENT_ID && !!process.env.SUPABASE_CLIENT_SECRET,
  },

  stripe: {
    clientId: () => optional("STRIPE_CLIENT_ID"),
    secretKey: () => optional("STRIPE_SECRET_KEY"),
    configured: () => !!process.env.STRIPE_CLIENT_ID && !!process.env.STRIPE_SECRET_KEY,
  },
};

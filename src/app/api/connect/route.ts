import { NextRequest, NextResponse } from "next/server";
import { getGitHubAuthUrl } from "@/lib/providers/github";
import { getVercelAuthUrl } from "@/lib/providers/vercel";
import { getSupabaseAuthUrl } from "@/lib/providers/supabase";
import { getStripeAuthUrl } from "@/lib/providers/stripe";
import crypto from "crypto";

/**
 * GET /api/connect?service=github|vercel|supabase|stripe
 * Returns the OAuth URL for any supported service.
 */
export async function GET(request: NextRequest) {
  const service = request.nextUrl.searchParams.get("service");
  const state = crypto.randomBytes(16).toString("hex");

  const urlMap: Record<string, () => string> = {
    github: () => getGitHubAuthUrl(state),
    vercel: () => getVercelAuthUrl(state),
    supabase: () => getSupabaseAuthUrl(state),
    stripe: () => getStripeAuthUrl(state),
  };

  if (!service || !urlMap[service]) {
    return NextResponse.json(
      { error: "Invalid service. Use: github, vercel, supabase, stripe" },
      { status: 400 }
    );
  }

  try {
    const url = urlMap[service]();
    return NextResponse.json({ url, state });
  } catch {
    return NextResponse.json(
      { error: `Failed to generate ${service} auth URL. Check env vars.` },
      { status: 500 }
    );
  }
}

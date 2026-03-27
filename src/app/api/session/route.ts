import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { detectMode } from "@/lib/mode";
import { checkCliInstalled, checkAuth } from "@/lib/stripe-projects";

/**
 * GET /api/session
 * Returns connection status for all services + active deploy mode.
 */
export async function GET() {
  const session = await getSession();
  const mode = await detectMode();
  const cliStatus = await checkCliInstalled();
  const stripeAuth = cliStatus.installed ? await checkAuth() : false;

  return NextResponse.json({
    mode,
    github: session.github
      ? { connected: true, user: session.github.user }
      : { connected: false },
    vercel: { connected: !!session.vercel },
    supabase: { connected: !!session.supabase },
    stripe: { connected: !!session.stripe },
    stripeCli: {
      installed: cliStatus.installed,
      version: cliStatus.version,
      authenticated: stripeAuth,
    },
  });
}

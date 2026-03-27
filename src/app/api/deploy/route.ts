import { NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { runPipeline } from "@/lib/pipeline";
import { listOrganizations } from "@/lib/providers/supabase";

/**
 * POST /api/deploy
 * Start the deploy pipeline with SSE progress streaming.
 * Auto-detects whether to use Stripe Projects or direct mode.
 */
export async function POST(request: NextRequest) {
  const session = await getSession();

  if (!session.github) {
    return new Response("GitHub not connected", { status: 401 });
  }

  const { owner, repo, branch } = await request.json();
  if (!owner || !repo) {
    return new Response("owner and repo are required", { status: 400 });
  }

  // Get Supabase org ID for direct mode
  let supabaseOrgId: string | undefined;
  if (session.supabase) {
    try {
      const orgs = await listOrganizations(session.supabase.token);
      supabaseOrgId = orgs[0]?.id;
    } catch { /* continue without */ }
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      runPipeline(
        {
          githubToken: session.github!.token,
          repoOwner: owner,
          repoName: repo,
          repoBranch: branch,
          vercelToken: session.vercel?.token,
          vercelTeamId: session.vercel?.teamId,
          supabaseToken: session.supabase?.token,
          supabaseOrgId,
          stripeAccessToken: session.stripe?.accessToken,
          stripePublishableKey: session.stripe?.publishableKey,
        },
        (event) => {
          const data = JSON.stringify(event);
          controller.enqueue(encoder.encode(`data: ${data}\n\n`));
          if (event.step === "complete" || event.step === "error") {
            controller.close();
          }
        }
      ).catch((err) => {
        const errorEvent = JSON.stringify({
          step: "error",
          message: err.message || "Pipeline failed",
          progress: 0,
        });
        controller.enqueue(encoder.encode(`data: ${errorEvent}\n\n`));
        controller.close();
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}

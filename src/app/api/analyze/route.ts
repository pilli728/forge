import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { readRepoForAnalysis } from "@/lib/providers/github";
import { analyzeRepo } from "@/lib/analyzer";

/**
 * POST /api/analyze
 * Analyze a GitHub repo to detect stack, services, and env vars.
 */
export async function POST(request: NextRequest) {
  const session = await getSession();

  if (!session.github) {
    return NextResponse.json(
      { error: "GitHub not connected" },
      { status: 401 }
    );
  }

  const { owner, repo, branch } = await request.json();

  if (!owner || !repo) {
    return NextResponse.json(
      { error: "owner and repo are required" },
      { status: 400 }
    );
  }

  try {
    const files = await readRepoForAnalysis(
      session.github.token,
      owner,
      repo,
      branch
    );

    const analysis = analyzeRepo(files);

    return NextResponse.json({ analysis });
  } catch (error) {
    console.error("Analysis failed:", error);
    return NextResponse.json(
      { error: "Failed to analyze repository" },
      { status: 500 }
    );
  }
}

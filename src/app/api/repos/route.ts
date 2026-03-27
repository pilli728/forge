import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { listUserRepos } from "@/lib/providers/github";

/**
 * GET /api/repos
 * List the user's GitHub repos (requires GitHub connection).
 */
export async function GET() {
  const session = await getSession();

  if (!session.github) {
    return NextResponse.json(
      { error: "GitHub not connected" },
      { status: 401 }
    );
  }

  try {
    const repos = await listUserRepos(session.github.token);
    return NextResponse.json({ repos });
  } catch (error) {
    console.error("Failed to list repos:", error);
    return NextResponse.json(
      { error: "Failed to list repos" },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { exchangeGitHubCode, getGitHubUser } from "@/lib/providers/github";
import { updateSession } from "@/lib/session";

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const code = searchParams.get("code");
  const error = searchParams.get("error");

  if (error) {
    return NextResponse.redirect(
      new URL(`/?error=github_${error}`, request.url)
    );
  }

  if (!code) {
    return NextResponse.redirect(
      new URL("/?error=github_no_code", request.url)
    );
  }

  try {
    const token = await exchangeGitHubCode(code);
    const user = await getGitHubUser(token);

    await updateSession({
      github: {
        token,
        user: {
          login: user.login,
          id: user.id,
          avatar_url: user.avatar_url,
          name: user.name,
        },
      },
    });

    return NextResponse.redirect(new URL("/", request.url));
  } catch (err) {
    console.error("GitHub OAuth error:", err);
    return NextResponse.redirect(
      new URL("/?error=github_exchange_failed", request.url)
    );
  }
}

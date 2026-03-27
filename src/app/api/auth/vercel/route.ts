import { NextRequest, NextResponse } from "next/server";
import { exchangeVercelCode } from "@/lib/providers/vercel";
import { updateSession } from "@/lib/session";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const error = request.nextUrl.searchParams.get("error");

  if (error) return NextResponse.redirect(new URL(`/?error=vercel_${error}`, request.url));
  if (!code) return NextResponse.redirect(new URL("/?error=vercel_no_code", request.url));

  try {
    const { access_token, team_id } = await exchangeVercelCode(code);
    await updateSession({ vercel: { token: access_token, teamId: team_id } });
    return NextResponse.redirect(new URL("/", request.url));
  } catch (err) {
    console.error("Vercel OAuth error:", err);
    return NextResponse.redirect(new URL("/?error=vercel_exchange_failed", request.url));
  }
}

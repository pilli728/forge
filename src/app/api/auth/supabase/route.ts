import { NextRequest, NextResponse } from "next/server";
import { exchangeSupabaseCode } from "@/lib/providers/supabase";
import { updateSession } from "@/lib/session";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const error = request.nextUrl.searchParams.get("error");

  if (error) return NextResponse.redirect(new URL(`/?error=supabase_${error}`, request.url));
  if (!code) return NextResponse.redirect(new URL("/?error=supabase_no_code", request.url));

  try {
    const { access_token, refresh_token } = await exchangeSupabaseCode(code);
    await updateSession({ supabase: { token: access_token, refreshToken: refresh_token } });
    return NextResponse.redirect(new URL("/", request.url));
  } catch (err) {
    console.error("Supabase OAuth error:", err);
    return NextResponse.redirect(new URL("/?error=supabase_exchange_failed", request.url));
  }
}

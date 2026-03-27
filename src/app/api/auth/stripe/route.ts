import { NextRequest, NextResponse } from "next/server";
import { exchangeStripeCode } from "@/lib/providers/stripe";
import { updateSession } from "@/lib/session";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const error = request.nextUrl.searchParams.get("error");

  if (error) return NextResponse.redirect(new URL(`/?error=stripe_${error}`, request.url));
  if (!code) return NextResponse.redirect(new URL("/?error=stripe_no_code", request.url));

  try {
    const creds = await exchangeStripeCode(code);
    await updateSession({
      stripe: {
        accessToken: creds.access_token,
        userId: creds.stripe_user_id,
        publishableKey: creds.stripe_publishable_key,
      },
    });
    return NextResponse.redirect(new URL("/", request.url));
  } catch (err) {
    console.error("Stripe OAuth error:", err);
    return NextResponse.redirect(new URL("/?error=stripe_exchange_failed", request.url));
  }
}

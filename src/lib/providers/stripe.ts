/**
 * Stripe provider - OAuth Connect flow
 */

import { env } from "../env";

export function getStripeAuthUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: env.stripe.clientId(),
    response_type: "code",
    scope: "read_write",
    state,
    redirect_uri: `${env.appUrl()}/api/auth/stripe`,
  });
  return `https://connect.stripe.com/oauth/authorize?${params}`;
}

export async function exchangeStripeCode(code: string): Promise<{
  access_token: string;
  stripe_user_id: string;
  stripe_publishable_key: string;
}> {
  const res = await fetch("https://connect.stripe.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_secret: env.stripe.secretKey(),
    }),
  });

  const data = await res.json();
  if (data.error) {
    throw new Error(`Stripe OAuth error: ${data.error_description || data.error}`);
  }

  return {
    access_token: data.access_token,
    stripe_user_id: data.stripe_user_id,
    stripe_publishable_key: data.stripe_publishable_key,
  };
}

export function getStripeEnvVars(credentials: {
  access_token: string;
  stripe_publishable_key: string;
}): Record<string, string> {
  return {
    STRIPE_SECRET_KEY: credentials.access_token,
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: credentials.stripe_publishable_key,
    STRIPE_PUBLISHABLE_KEY: credentials.stripe_publishable_key,
  };
}

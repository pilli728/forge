/**
 * Resend provider - API key based email service
 */

export function getResendEnvVars(apiKey: string): Record<string, string> {
  return { RESEND_API_KEY: apiKey };
}

export async function validateApiKey(apiKey: string): Promise<boolean> {
  try {
    const res = await fetch("https://api.resend.com/api-keys", {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    return res.ok;
  } catch {
    return false;
  }
}

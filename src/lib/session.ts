/**
 * Cookie-based session — supports both direct mode (multi-OAuth)
 * and Stripe Projects mode (GitHub-only OAuth).
 */

import { cookies } from "next/headers";
import crypto from "crypto";

const SESSION_COOKIE = "forge_session";
const SECRET = () => process.env.NEXTAUTH_SECRET || "dev-secret-change-me";

export interface Session {
  github?: {
    token: string;
    user: { login: string; id: number; avatar_url: string; name: string | null };
  };
  vercel?: {
    token: string;
    teamId: string | null;
  };
  supabase?: {
    token: string;
    refreshToken: string;
  };
  stripe?: {
    accessToken: string;
    userId: string;
    publishableKey: string;
  };
}

function encrypt(data: string): string {
  const key = crypto.scryptSync(SECRET(), "forge-salt", 32);
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  let encrypted = cipher.update(data, "utf8", "base64");
  encrypted += cipher.final("base64");
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}.${tag.toString("base64")}.${encrypted}`;
}

function decrypt(data: string): string {
  const [ivB64, tagB64, encrypted] = data.split(".");
  const key = crypto.scryptSync(SECRET(), "forge-salt", 32);
  const iv = Buffer.from(ivB64, "base64");
  const tag = Buffer.from(tagB64, "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  let decrypted = decipher.update(encrypted, "base64", "utf8");
  decrypted += decipher.final("utf8");
  return decrypted;
}

export async function getSession(): Promise<Session> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE)?.value;
  if (!raw) return {};
  try {
    return JSON.parse(decrypt(raw));
  } catch {
    return {};
  }
}

export async function setSession(session: Session): Promise<void> {
  const cookieStore = await cookies();
  const encrypted = encrypt(JSON.stringify(session));
  cookieStore.set(SESSION_COOKIE, encrypted, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function updateSession(updates: Partial<Session>): Promise<Session> {
  const session = await getSession();
  const updated = { ...session, ...updates };
  await setSession(updated);
  return updated;
}

export async function clearSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

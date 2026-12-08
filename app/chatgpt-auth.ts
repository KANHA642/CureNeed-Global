import { safeReturnPath } from '@/lib/return-path';
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "cloudflare:workers";
import {
  SESSION_COOKIE,
  verifySessionToken,
} from "@/lib/auth-session";

export type ChatGPTUser = {
  userId: string;
  displayName: string;
  email: string;
  fullName: string | null;
};

type UserRow = {
  id: string;
  email: string;
  name: string;
};

export async function getChatGPTUser(): Promise<ChatGPTUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;

  if (!token) return null;

  const config = env as unknown as {
    AUTH_SESSION_SECRET?: string;
  };

  if (!config.AUTH_SESSION_SECRET) {
    throw new Error("AUTH_SESSION_SECRET is missing.");
  }

  const userId = await verifySessionToken(
    token,
    config.AUTH_SESSION_SECRET
  );

  if (!userId) return null;

  if (!env.DB) throw new Error("Database is temporarily unavailable.");

  const user = await env.DB.prepare(
    "SELECT id, email, name FROM users WHERE id = ?"
  )
    .bind(userId)
    .first<UserRow>();

  if (!user) return null;

  return {
    userId: user.id,
    displayName: user.name || user.email,
    email: user.email,
    fullName: user.name || null,
  };
}

export async function requireChatGPTUser(
  returnTo: string
): Promise<ChatGPTUser> {
  const user = await getChatGPTUser();

  if (user) return user;

  redirect(chatGPTSignInPath(returnTo));
}

export function chatGPTSignInPath(returnTo: string): string {
  return `/login?return_to=${encodeURIComponent(
    safeReturnPath(returnTo)
  )}`;
}

export function chatGPTSignOutPath(returnTo = "/"): string {
  return `/logout?return_to=${encodeURIComponent(
    safeReturnPath(returnTo)
  )}`;
}
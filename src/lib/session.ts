import "server-only";
import { getIronSession, type SessionOptions } from "iron-session";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export type SessionData = { loggedIn?: boolean };

const SESSION_COOKIE = "portfolio_session";

/** Whether the login cookie is only sent over HTTPS. */
export function secureCookie() {
  return process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "false";
}

function options(): SessionOptions {
  const password = process.env.SESSION_SECRET;
  if (!password || password.length < 32) {
    throw new Error("SESSION_SECRET must be set and at least 32 characters long");
  }
  return {
    password,
    cookieName: SESSION_COOKIE,
    ttl: 60 * 60 * 12, // 12 hours
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      secure: secureCookie(),
    },
  };
}

export async function getSession() {
  return getIronSession<SessionData>(await cookies(), options());
}

/** Call at the start of every page and Server Action that touches data. */
export async function requireLogin() {
  const session = await getSession();
  if (!session.loggedIn) redirect("/login");
}

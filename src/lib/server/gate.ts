import "server-only";

import { headers } from "next/headers";
import { canOpen } from "@/lib/route-access";
import { readPass } from "./app-ticket";
import { auth } from "./better-auth";
import { prisma } from "./prisma";

type Visitor = { email: string; verified: boolean; admin: boolean };

/**
 * The visitor when they may open the apps that need a sign-in. The gate and /open both ask here: if they
 * disagreed, a visitor would be sent round in circles. An error is thrown on purpose, Nginx then keeps the app closed.
 */
export async function getVisitor(): Promise<(Visitor & { sessionId: string }) | null> {
  const session = await auth.api.getSession({
    headers: await headers(),
    // Nginx drops the cookie of a longer session, so the gate may not make one.
    query: { disableRefresh: true },
  });
  if (!session) return null;
  const { email, emailVerified, superAdmin } = session.user as typeof session.user & { superAdmin?: boolean | null };
  return { email, verified: emailVerified, admin: superAdmin === true, sessionId: session.session.id };
}

/** The same for an app with an address of its own. It ends with the session on the dashboard. */
export async function getAppVisitor(pass: string | undefined, host: string): Promise<Visitor | null> {
  const id = readPass(pass, host);
  if (!id) return null;
  const session = await prisma.session.findFirst({
    where: { id, expiresAt: { gt: new Date() } },
    select: { user: { select: { email: true, emailVerified: true, superAdmin: true } } },
  });
  return session && { email: session.user.email, verified: session.user.emailVerified, admin: session.user.superAdmin };
}

/**
 * What Nginx hears: open, with who it is, or closed. 401 leads to the sign-in, 403 says that this account has no access.
 * `only` is the header `X-Portslash-Only`, which Nginx sets for a route with a list of people.
 */
export function answerGate(visitor: Visitor | null, only: string | null): Response {
  if (!visitor?.verified) return new Response(null, { status: 401 });
  if (canOpen(visitor, only === null ? [] : only.split(",").map((email) => email.trim()))) {
    return new Response(null, { status: 204, headers: { "X-Portslash-User": visitor.email } });
  }
  // The page of Nginx shows this address as it is, so only one that cannot be read as HTML.
  const shown = /^[\w.+-]+@[\w.-]+$/.test(visitor.email) ? visitor.email : "this account";
  return new Response(null, { status: 403, headers: { "X-Portslash-User": shown } });
}

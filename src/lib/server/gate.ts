import "server-only";

import { headers } from "next/headers";
import { readPass } from "./app-ticket";
import { auth } from "./better-auth";
import { prisma } from "./prisma";

/**
 * The email of the visitor when they may open the apps that need a sign-in. The gate and /open both ask here: if they
 * disagreed, a visitor would be sent round in circles. An error is thrown on purpose, Nginx then keeps the app closed.
 */
export async function getVisitor(): Promise<{ email: string; verified: boolean; sessionId: string } | null> {
  const session = await auth.api.getSession({
    headers: await headers(),
    // Nginx drops the cookie of a longer session, so the gate may not make one.
    query: { disableRefresh: true },
  });
  return session && { email: session.user.email, verified: session.user.emailVerified, sessionId: session.session.id };
}

/** The same for an app with an address of its own. It ends with the session on the dashboard. */
export async function getAppVisitor(pass: string | undefined, host: string): Promise<{ email: string; verified: boolean } | null> {
  const id = readPass(pass, host);
  if (!id) return null;
  const session = await prisma.session.findFirst({
    where: { id, expiresAt: { gt: new Date() } },
    select: { user: { select: { email: true, emailVerified: true } } },
  });
  return session && { email: session.user.email, verified: session.user.emailVerified };
}

/** What Nginx hears: open, with who it is, or closed. */
export function answerGate(visitor: { email: string; verified: boolean } | null): Response {
  return visitor?.verified
    ? new Response(null, { status: 204, headers: { "X-Portslash-User": visitor.email } })
    : new Response(null, { status: 401 });
}

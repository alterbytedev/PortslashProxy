import "server-only";

import { headers } from "next/headers";
import { auth } from "./better-auth";

/**
 * The email of the visitor when they may open the apps that need a sign-in. The gate and /open both ask here: if they
 * disagreed, a visitor would be sent round in circles. An error is thrown on purpose, Nginx then keeps the app closed.
 */
export async function getVisitor(): Promise<{ email: string; verified: boolean } | null> {
  const session = await auth.api.getSession({
    headers: await headers(),
    // Nginx drops the cookie of a longer session, so the gate may not make one.
    query: { disableRefresh: true },
  });
  return session && { email: session.user.email, verified: session.user.emailVerified };
}

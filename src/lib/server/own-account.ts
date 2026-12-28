import "server-only";

import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { decodeJwt } from "jose";
import { env } from "@/config/env";

/** Another way to sign in would stay with the account when the owner of the address takes it over. */
const NEEDS_VERIFIED_EMAIL = ["/passkey/generate-register-options", "/passkey/verify-registration", "/two-factor/enable"];

/** The address a link to verify was made for. Better Auth checks the signature afterwards. */
function emailOf(token: unknown): string | null {
  try {
    const { email } = decodeJwt(String(token));
    return typeof email === "string" ? email.toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * Anyone can sign up with the address of someone else, and choose the password. So an address is only verified in a
 * browser that is signed in to that account: then one person knows the password and reads the email.
 * Who did not sign up uses "Forgot password". See docs/ai/backend.md#sign-up-and-sign-in
 */
export const ownAccount = () => ({
  id: "own-account",
  hooks: {
    before: [
      {
        matcher: (ctx: { path?: string }) => ctx.path === "/verify-email",
        handler: createAuthMiddleware(async (ctx) => {
          const email = emailOf(ctx.query?.token);
          const session = await getSessionFromCtx(ctx);
          if (!email || session?.user.email.toLowerCase() !== email) throw ctx.redirect(`${env.APP_URL}/login?verify=first`);
        }),
      },
      {
        matcher: (ctx: { path?: string }) => NEEDS_VERIFIED_EMAIL.includes(ctx.path ?? ""),
        handler: createAuthMiddleware(async (ctx) => {
          const session = await getSessionFromCtx(ctx);
          if (session && !session.user.emailVerified) throw new APIError("FORBIDDEN", { message: "Verify your email first." });
        }),
      },
    ],
  },
});

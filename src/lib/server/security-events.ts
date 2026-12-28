import "server-only";

import { APIError, createAuthMiddleware } from "better-auth/api";
import { getClientIdentifier } from "./rate-limit";
import { logSecurity, type SecurityAction } from "./services/security-log.service";

type Person = { id?: string; email: string };

/** Signing in ends here, whichever way. A password that still needs a code leaves no new session. */
const SIGN_INS = [
  "/sign-in/email",
  "/two-factor/verify-totp",
  "/two-factor/verify-backup-code",
  "/passkey/verify-authentication",
  "/callback/:id",
  "/oauth2/callback/:providerId",
];

/** What a signed-in person does to their own way in, when it worked. */
const OWN: Record<string, SecurityAction> = {
  "/change-password": "password.changed",
  "/two-factor/disable": "second-step.off",
  "/passkey/verify-registration": "passkey.added",
  "/passkey/delete-passkey": "passkey.removed",
  "/impersonation/start": "impersonation.started",
};

/** Writes the security log for everything that goes through Better Auth, from our forms and from /api/auth alike. */
export const securityEvents = () => ({
  id: "security-events",
  hooks: {
    after: [
      {
        matcher: () => true,
        handler: createAuthMiddleware(async (ctx) => {
          const path = ctx.path ?? "";
          const failed = ctx.context.returned instanceof APIError;
          const own = ctx.context.session?.user as Person | undefined;
          const signedIn = ctx.context.newSession?.user as Person | undefined;
          const tried = (ctx.body as { email?: unknown } | undefined)?.email;
          const typed = typeof tried === "string" ? { email: tried.toLowerCase() } : undefined;
          const write = (action: SecurityAction, who: Person | undefined, detail?: string) =>
            who ? logSecurity(action, who, { detail, ip: getClientIdentifier(ctx.headers) }) : undefined;

          if (path === "/sign-in/email" && failed) return write("sign-in.failed", typed);
          if (path === "/change-password" && failed) return write("password.change-failed", own);
          if (failed) return;
          // With a session already, the code turned two-factor on; without one it finished a sign-in.
          if (path === "/two-factor/verify-totp" && own) return write("second-step.on", own);
          if (SIGN_INS.includes(path)) return write("sign-in", signedIn);
          if (path === "/sign-up/email") return write("account.created", typed);
          if (path === "/verify-email") return write("email.verified", own);
          if (path === "/request-password-reset") return write("password.reset-asked", typed);
          if (path === "/impersonation/stop") return write("impersonation.stopped", own);
          const target = (ctx.context.returned as { email?: string } | undefined)?.email;
          if (OWN[path]) return write(OWN[path], own, path === "/impersonation/start" ? target : undefined);
        }),
      },
    ],
  },
});

import "server-only";

import type { GenericEndpointContext } from "better-auth";
import { APIError, createAuthEndpoint, createAuthMiddleware, getSessionFromCtx, sessionMiddleware } from "better-auth/api";
import { deleteSessionCookie, setSessionCookie } from "better-auth/cookies";
import { z } from "zod";
import { needsSecondStep } from "./second-step";

/**
 * The way back: holds the session of the super admin. Signed, and not readable by scripts. That a session is one to look
 * with stands in the session itself (`impersonatedBy`), because the browser can drop a cookie.
 */
const IMPERSONATOR_COOKIE = "impersonator";

/** Looking as someone else ends by itself after this long. */
const HOURS = 1;

/** The cookie holds two sessions: the one of the super admin, and the one they look with. */
const SEPARATOR = ".";

/** What could stay with the account, or end what its owner does, after looking has ended. */
const OWNER_ONLY =
  /^\/(passkey|two-factor)\/|^\/(list-sessions|revoke-session|revoke-sessions|revoke-other-sessions|change-password|change-email|update-user|delete-user|link-social|unlink-account|list-accounts|get-access-token|refresh-token|account-info|verify-password|oauth2\/link)$/;

type Looking = { token: string; createdAt: Date; impersonatedBy?: string | null };

/**
 * The session of the super admin, but only together with the session it was made for. Without that check, whoever
 * signs in next on this browser could press "Back to my account" and be the super admin.
 */
async function readAdminToken(ctx: GenericEndpointContext, currentToken: string): Promise<string | null> {
  const value = await ctx.getSignedCookie(IMPERSONATOR_COOKIE, ctx.context.secret);
  if (!value) return null;
  const [adminToken, lookingToken] = value.split(SEPARATOR);
  return adminToken && lookingToken === currentToken ? adminToken : null;
}

function clearCookie(ctx: GenericEndpointContext) {
  ctx.setCookie(IMPERSONATOR_COOKIE, "", { ...ctx.context.authCookies.sessionToken.attributes, maxAge: 0 });
}

/**
 * Super admins look at the site as one of its people, to find what they see. Only super admins can start it,
 * never as another super admin, and each start is in the activity log of the tenant. See docs/ai/backend.md#second-step-passkeys-and-looking-as-someone-else
 */
export const impersonation = () => ({
  id: "impersonation",
  schema: { session: { fields: { impersonatedBy: { type: "string" as const, required: false, input: false } } } },
  endpoints: {
    startImpersonating: createAuthEndpoint(
      "/impersonation/start",
      { method: "POST", body: z.object({ userId: z.string().min(1) }), use: [sessionMiddleware] },
      async (ctx) => {
        const me = ctx.context.session.user as { id: string; superAdmin?: boolean | null; twoFactorEnabled?: boolean | null };
        if (me.superAdmin !== true) throw new APIError("FORBIDDEN", { message: "Only a super admin can do this." });
        if (needsSecondStep(me)) throw new APIError("FORBIDDEN", { message: "Turn on the second step for your account first." });
        if (ctx.body.userId === me.id) throw new APIError("BAD_REQUEST", { message: "That is you already." });
        const target = await ctx.context.internalAdapter.findUserById(ctx.body.userId);
        if (!target) throw new APIError("NOT_FOUND", { message: "That person does not exist." });
        if ((target as { superAdmin?: boolean | null }).superAdmin === true) {
          throw new APIError("FORBIDDEN", { message: "Super admins cannot be looked at as someone else." });
        }

        const session = await ctx.context.internalAdapter.createSession(
          target.id,
          true,
          { expiresAt: new Date(Date.now() + HOURS * 60 * 60 * 1000), impersonatedBy: me.id },
          true,
        );
        if (!session) throw new APIError("INTERNAL_SERVER_ERROR", { message: "Could not start. Try again." });

        await ctx.setSignedCookie(IMPERSONATOR_COOKIE, `${ctx.context.session.session.token}${SEPARATOR}${session.token}`, ctx.context.secret, {
          ...ctx.context.authCookies.sessionToken.attributes,
          maxAge: HOURS * 60 * 60,
        });
        deleteSessionCookie(ctx);
        await setSessionCookie(ctx, { session, user: target }, true);
        return ctx.json({ email: target.email });
      },
    ),
    stopImpersonating: createAuthEndpoint(
      "/impersonation/stop",
      { method: "POST", use: [sessionMiddleware] },
      async (ctx) => {
        const current = ctx.context.session.session.token;
        const adminToken = await readAdminToken(ctx, current);
        clearCookie(ctx);
        if (!adminToken) {
          // Without the way back, this session is of no use to anyone.
          if ((ctx.context.session.session as Looking).impersonatedBy) {
            await ctx.context.internalAdapter.deleteSession(current);
            deleteSessionCookie(ctx);
          }
          throw new APIError("BAD_REQUEST", { message: "You are not looking as someone else." });
        }

        const admin = await ctx.context.internalAdapter.findSession(adminToken);
        await ctx.context.internalAdapter.deleteSession(current);
        if (!admin || (admin.user as { superAdmin?: boolean | null }).superAdmin !== true) {
          deleteSessionCookie(ctx);
          throw new APIError("FORBIDDEN", { message: "Your session as a super admin has ended. Sign in again." });
        }
        await setSessionCookie(ctx, admin, false);
        return ctx.json({ ok: true });
      },
    ),
  },
  hooks: {
    before: [
      {
        // Signing out while looking as someone else ends both sessions, so nothing is left for the next person.
        matcher: (ctx: { path?: string }) => ctx.path === "/sign-out",
        handler: createAuthMiddleware(async (ctx) => {
          const current = await ctx.getSignedCookie(ctx.context.authCookies.sessionToken.name, ctx.context.secret);
          const adminToken = current ? await readAdminToken(ctx, current) : null;
          if (adminToken) await ctx.context.internalAdapter.deleteSession(adminToken);
          clearCookie(ctx);
        }),
      },
      {
        matcher: (ctx: { path?: string }) => OWNER_ONLY.test(ctx.path ?? ""),
        handler: createAuthMiddleware(async (ctx) => {
          const session = await getSessionFromCtx(ctx);
          if ((session?.session as Looking | undefined)?.impersonatedBy) {
            throw new APIError("FORBIDDEN", { message: "You cannot change how someone else signs in." });
          }
        }),
      },
    ],
    after: [
      {
        // Better Auth makes a session live longer while it is used, so the end is checked here and not by its date.
        matcher: (ctx: { path?: string }) => ctx.path === "/get-session",
        handler: createAuthMiddleware(async (ctx) => {
          const session = (ctx.context.returned as { session?: Looking } | null)?.session;
          if (!session?.impersonatedBy) return;
          if (Date.now() - new Date(session.createdAt).getTime() < HOURS * 60 * 60 * 1000) return;
          await ctx.context.internalAdapter.deleteSession(session.token);
          deleteSessionCookie(ctx);
          return ctx.json(null);
        }),
      },
    ],
  },
});

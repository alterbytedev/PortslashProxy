import { headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { getPathAfterLogin } from "@/config/auth-paths";
import { env } from "@/config/env";
import { sso } from "@/config/sso";
import { withRateLimit } from "@/lib/server/api-helpers";
import { getAuthUser } from "@/lib/server/auth";
import { auth } from "@/lib/server/better-auth";
import { reportError } from "@/lib/server/report-error";
import { SSO_PROVIDER } from "@/lib/server/services/sso.service";

/**
 * The one address that the other website links to: `/sso?to=/dashboard/projects`.
 * Signed in already: straight on. Else over there and back, without a form.
 */
export const GET = withRateLimit(async (request: NextRequest) => {
  const to = getPathAfterLogin(request.nextUrl.searchParams.get("to") ?? undefined);
  const send = (address: string) => NextResponse.redirect(address, { headers: { "Cache-Control": "no-store" } });
  const go = (path: string) => send(env.APP_URL + path);
  if (await getAuthUser()) return go(to);
  if (!sso) return go(`/login?${new URLSearchParams({ callbackUrl: to })}`);
  try {
    const { url } = await auth.api.signInSocial({
      body: { provider: SSO_PROVIDER, callbackURL: env.APP_URL + to, errorCallbackURL: `${env.APP_URL}/login` },
      headers: await headers(),
    });
    return send(url!);
  } catch (error) {
    // The other website is down, or its settings changed.
    await reportError(error, "sso");
    return go("/login?error=sso_unavailable");
  }
});

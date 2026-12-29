import { NextResponse, type NextRequest } from "next/server";
import { OPEN_APP_PATH, VERIFY_EMAIL_PATH } from "@/config/auth-paths";
import { env } from "@/config/env";
import { getAppHost } from "@/lib/route-address";
import { makeTicket } from "@/lib/server/app-ticket";
import { getVisitor } from "@/lib/server/gate";
import { listRoutes } from "@/lib/server/services/proxy.service";

/** On the address of the dashboard: signs in when needed, and gives a ticket for one app. Only for an app that is there. */
export async function GET(request: NextRequest) {
  const { search, searchParams } = request.nextUrl;
  const host = searchParams.get("host") ?? "";
  const visitor = await getVisitor();
  if (!visitor) return NextResponse.redirect(`${env.APP_URL}/login?${new URLSearchParams({ callbackUrl: OPEN_APP_PATH + search })}`);
  if (!visitor.verified) return NextResponse.redirect(`${env.APP_URL}${VERIFY_EMAIL_PATH}`);

  const { routes, apps } = await listRoutes();
  const state = searchParams.get("state");
  if (!apps || !state || !routes.some((route) => route.own_address && route.enabled && getAppHost(apps, route.name) === host)) {
    return NextResponse.redirect(`${env.APP_URL}/dashboard`);
  }
  const ticket = makeTicket({ session: visitor.sessionId, host, state, to: searchParams.get("to") ?? "" });
  const response = NextResponse.redirect(`https://${host}/.portslash/enter?${new URLSearchParams({ ticket })}`);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

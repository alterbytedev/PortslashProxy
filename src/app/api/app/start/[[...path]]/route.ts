import { NextResponse, type NextRequest } from "next/server";
import { OPEN_APP_PATH } from "@/config/auth-paths";
import { env } from "@/config/env";
import { asPath, COOKIE_RULES, makeState, STATE_COOKIE } from "@/lib/server/app-ticket";

const START = "/api/app/start";

/**
 * On the address of the app, as /.portslash/start/<path>: Nginx sends people here who are not signed in. The random value
 * makes the ticket good for this browser only. Two tabs share it, or the first one would fail.
 */
export function GET(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const state = request.cookies.get(STATE_COOKIE)?.value || makeState();
  const asked = new URLSearchParams({ host: request.headers.get("host") ?? "", state, to: asPath(pathname.slice(START.length)) + search });
  const response = NextResponse.redirect(`${env.APP_URL}${OPEN_APP_PATH}?${asked}`);
  response.cookies.set(STATE_COOKIE, state, COOKIE_RULES);
  response.headers.set("Cache-Control", "no-store");
  return response;
}

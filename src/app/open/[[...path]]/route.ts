import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { OPEN_PATH, VERIFY_EMAIL_PATH } from "@/config/auth-paths";
import { env } from "@/config/env";
import { getVisitor } from "@/lib/server/gate";

/** Nginx sends people here who open an app without being signed in: /open/shop/a leads to /shop/a, after signing in. */
export async function GET(request: NextRequest) {
  // Without the base path.
  const { pathname, search } = request.nextUrl;
  // One slash: with two, the browser would read a name of another site.
  const asked = `/${pathname.slice(OPEN_PATH.length).replace(/^[/\\]+/, "")}${search}`;
  const visitor = await getVisitor();
  if (visitor?.verified) return NextResponse.redirect(new URL(env.APP_URL).origin + asked);
  return NextResponse.redirect(
    visitor
      ? `${env.APP_URL}${VERIFY_EMAIL_PATH}`
      : `${env.APP_URL}/login?${new URLSearchParams({ callbackUrl: OPEN_PATH + asked })}`
  );
}

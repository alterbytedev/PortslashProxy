import { NextResponse, type NextRequest } from "next/server";
import { APP_COOKIE, COOKIE_RULES, makePass, readTicket, STATE_COOKIE } from "@/lib/server/app-ticket";

/** On the address of the app, as /.portslash/enter: the ticket becomes a cookie of this address. */
export function GET(request: NextRequest) {
  const host = request.headers.get("host") ?? "";
  const ticket = readTicket(request.nextUrl.searchParams.get("ticket") ?? undefined, host, request.cookies.get(STATE_COOKIE)?.value);
  // Not back by itself: a browser that refuses cookies would go round in circles.
  if (!ticket) {
    return new Response("This link is too old, or it is from another browser. Open the address of the app again.", {
      status: 400,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  const response = NextResponse.redirect(`https://${host}${ticket.to}`);
  response.cookies.set(APP_COOKIE, makePass(ticket.session, host), COOKIE_RULES);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

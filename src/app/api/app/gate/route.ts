import type { NextRequest } from "next/server";
import { APP_COOKIE } from "@/lib/server/app-ticket";
import { answerGate, getAppVisitor } from "@/lib/server/gate";

/** As /api/gate, for an app with an address of its own. Nginx asks it with the address of the app as `Host`. */
export async function GET(request: NextRequest) {
  const visitor = await getAppVisitor(request.cookies.get(APP_COOKIE)?.value, request.headers.get("host") ?? "");
  return answerGate(visitor, request.headers.get("x-portslash-only"));
}

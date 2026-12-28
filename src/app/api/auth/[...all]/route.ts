import type { NextRequest } from "next/server";
import { env } from "@/config/env";
import { auth } from "@/lib/server/better-auth";

/** Next.js takes the base path out of the address, and Better Auth looks for its own full one. */
function handler(request: NextRequest): Promise<Response> {
  const { pathname, search } = request.nextUrl;
  return auth.handler(new Request(`${env.BETTER_AUTH_URL}${pathname}${search}`, request));
}

export { handler as GET, handler as POST, handler as PUT, handler as PATCH, handler as DELETE };

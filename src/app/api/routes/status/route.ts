import { NextResponse } from "next/server";
import { withPermissionAndRateLimit } from "@/lib/server/api-helpers";
import { getRouteStatus, ProxyDownError } from "@/lib/server/services/proxy.service";

/** Which routes and servers answer now, by the name of the route. Apart from the list, because it can take a second. */
export const GET = withPermissionAndRateLimit(["platform:site"], async () => {
  try {
    return NextResponse.json({ data: await getRouteStatus() });
  } catch (error) {
    if (error instanceof ProxyDownError) return NextResponse.json({ error: error.message }, { status: 503 });
    throw error;
  }
});

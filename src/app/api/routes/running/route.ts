import { NextResponse } from "next/server";
import { withPermissionAndRateLimit } from "@/lib/server/api-helpers";
import { listRunningApps, ProxyDownError } from "@/lib/server/services/proxy.service";

/** Web apps on this server without a route, to pick one in the form. Looking takes a moment, so only when asked. */
export const GET = withPermissionAndRateLimit(["platform:site"], async () => {
  try {
    return NextResponse.json({ data: await listRunningApps() });
  } catch (error) {
    if (error instanceof ProxyDownError) return NextResponse.json({ error: error.message }, { status: 503 });
    throw error;
  }
});

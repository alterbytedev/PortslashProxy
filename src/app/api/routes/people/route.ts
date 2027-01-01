import { NextResponse } from "next/server";
import { withPermissionAndRateLimit } from "@/lib/server/api-helpers";
import { listAccountEmails } from "@/lib/server/services/user.service";

/** The accounts to pick from for a route that is only for some people. Asked when someone wants to pick. */
export const GET = withPermissionAndRateLimit(["platform:site"], async () => NextResponse.json({ data: await listAccountEmails() }));

import { NextResponse } from "next/server";
import { isDatabaseReachable } from "@/lib/server/services/health.service";

/** For a load balancer: whether this server can do its work now, so also whether it reaches the database. */
export async function GET() {
  return (await isDatabaseReachable())
    ? NextResponse.json({ status: "ok" })
    : NextResponse.json({ status: "unavailable" }, { status: 503 });
}

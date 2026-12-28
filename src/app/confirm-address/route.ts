import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/config/env";
import { confirmAddress } from "@/lib/server/services/proxy.service";

/**
 * Whoever opens the new address with this token shows that it works, so it stays. No sign-in: the token was only given
 * to the admin who changed the address, and all it does is keep that change.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const setup = searchParams.get("setup");
  const confirmed = await confirmAddress(searchParams.get("token") ?? "");
  const next = setup
    ? `/setup?${new URLSearchParams({ token: setup, ...(confirmed && { step: "security" }) })}`
    : `/dashboard/platform/server?address=${confirmed ? "kept" : "expired"}`;
  return NextResponse.redirect(`${env.APP_URL}${next}`);
}

import { NextResponse } from "next/server";
import { ORIGIN, SERVER_ID } from "@/lib/server/server-id";

/** `server` and `origin` are how Settings sees that an address leads here, and that the dashboard knows its new one. */
export async function GET() {
  return NextResponse.json({ status: "ok", server: SERVER_ID, origin: ORIGIN });
}

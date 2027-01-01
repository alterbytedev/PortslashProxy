import type { NextRequest } from "next/server";
import { answerGate, getVisitor } from "@/lib/server/gate";

/** Nginx asks this for every request to an app that needs a sign-in. See docs/ai/proxy.md */
export async function GET(request: NextRequest) {
  return answerGate(await getVisitor(), request.headers.get("x-portslash-only"));
}

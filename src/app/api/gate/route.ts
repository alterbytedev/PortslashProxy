import { getVisitor } from "@/lib/server/gate";

/** Nginx asks this for every request to an app that needs a sign-in. See docs/ai/proxy.md */
export async function GET() {
  const visitor = await getVisitor();
  return visitor?.verified
    ? new Response(null, { status: 204, headers: { "X-Portslash-User": visitor.email } })
    : new Response(null, { status: 401 });
}

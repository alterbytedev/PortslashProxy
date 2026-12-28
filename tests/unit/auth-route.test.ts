import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";

const { handler } = vi.hoisted(() => ({ handler: vi.fn<(request: Request) => Promise<Response>>(async () => new Response()) }));
vi.mock("@/lib/server/better-auth", () => ({ auth: { handler } }));

import { POST } from "@/app/api/auth/[...all]/route";

it("gives Better Auth the full address: Next.js takes the base path out, and every link in an email would be a 404", async () => {
  await POST(new NextRequest("http://127.0.0.1:3000/api/auth/verify-email?token=a%2Bb", { method: "POST", body: "{}", headers: { cookie: "a=b" } }));
  const [request] = handler.mock.calls[0];
  expect(request.url).toBe("http://localhost:3000/portslash/api/auth/verify-email?token=a%2Bb");
  expect([request.method, request.headers.get("cookie"), await request.text()]).toEqual(["POST", "a=b", "{}"]);
});

import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("@/lib/server/better-auth", () => ({ auth: { api: { getSession } } }));

import { GET as gate } from "@/app/api/gate/route";
import { GET as open } from "@/app/open/[[...path]]/route";

const session = (emailVerified: boolean) => ({ user: { email: "ana@example.com", emailVerified } });
/** Next.js takes the base path off, as here. */
const visit = async (path: string) =>
  (await open(new NextRequest(`http://127.0.0.1:3000/open${path}`))).headers.get("location");

beforeEach(() => void getSession.mockResolvedValue(session(true)));

it("lets in who is signed in, and says who that is", async () => {
  const response = await gate();
  expect(response.status).toBe(204);
  expect(response.headers.get("x-portslash-user")).toBe("ana@example.com");
  expect(await visit("/shop/a%20b/?x=1&y=2")).toBe("http://localhost:3000/shop/a%20b/?x=1&y=2");
});

it("keeps out who is not, or did not verify the address, and never in circles", async () => {
  getSession.mockResolvedValue(null);
  expect((await gate()).status).toBe(401);
  expect(await visit("/shop/?a=1")).toBe("http://localhost:3000/portslash/login?callbackUrl=%2Fopen%2Fshop%2F%3Fa%3D1");
  getSession.mockResolvedValue(session(false));
  expect((await gate()).status).toBe(401);
  expect(await visit("/shop/")).toBe("http://localhost:3000/portslash/verify-email");
});

it("fails when it cannot know, so Nginx keeps the app closed", async () => {
  getSession.mockRejectedValue(new Error("database away"));
  await expect(gate()).rejects.toThrow();
});

it.each(["//evil.example/x", "/\\evil.example", "///evil.example"])("never leads to another site: %s", async (path) => {
  expect(new URL((await visit(path))!).origin).toBe("http://localhost:3000");
});

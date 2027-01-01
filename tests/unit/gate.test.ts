import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
const { getSession, findFirst, listRoutes } = vi.hoisted(() => ({ getSession: vi.fn(), findFirst: vi.fn(), listRoutes: vi.fn() }));
vi.mock("@/lib/server/prisma", () => ({ prisma: { session: { findFirst } } }));
vi.mock("@/lib/server/services/proxy.service", () => ({ listRoutes }));
vi.mock("@/lib/server/better-auth", () => ({ auth: { api: { getSession } } }));

import { GET as enter } from "@/app/api/app/enter/route";
import { GET as appGate } from "@/app/api/app/gate/route";
import { GET as start } from "@/app/api/app/start/[[...path]]/route";
import { GET as gate } from "@/app/api/gate/route";
import { GET as openApp } from "@/app/open-app/route";
import { GET as open } from "@/app/open/[[...path]]/route";
import { APP_COOKIE, makePass, makeTicket, STATE_COOKIE } from "@/lib/server/app-ticket";

const session = (emailVerified: boolean) => ({ user: { email: "ana@example.com", emailVerified }, session: { id: "s1" } });
/** As Nginx asks, with the list of people of the route when it has one. */
const askGate = (only?: string) => gate(new NextRequest("http://127.0.0.1:3000/api/gate", { headers: only ? { "x-portslash-only": only } : {} }));
/** Next.js takes the base path off, as here. */
const visit = async (path: string) =>
  (await open(new NextRequest(`http://127.0.0.1:3000/open${path}`))).headers.get("location");

beforeEach(() => void getSession.mockResolvedValue(session(true)));

it("lets in who is signed in, and says who that is", async () => {
  const response = await askGate();
  expect(response.status).toBe(204);
  expect(response.headers.get("x-portslash-user")).toBe("ana@example.com");
  expect(await visit("/shop/a%20b/?x=1&y=2")).toBe("http://localhost:3000/shop/a%20b/?x=1&y=2");
});

it("keeps out who is not, or did not verify the address, and never in circles", async () => {
  getSession.mockResolvedValue(null);
  expect((await askGate()).status).toBe(401);
  expect(await visit("/shop/?a=1")).toBe("http://localhost:3000/portslash/login?callbackUrl=%2Fopen%2Fshop%2F%3Fa%3D1");
  getSession.mockResolvedValue(session(false));
  expect((await askGate()).status).toBe(401);
  expect(await visit("/shop/")).toBe("http://localhost:3000/portslash/verify-email");
});

it("says no access to an account that is not on the list, and never to an admin", async () => {
  expect((await askGate("ana@example.com,bo@example.com")).status).toBe(204);
  expect((await askGate("bo@example.com")).status).toBe(403);
  getSession.mockResolvedValue({ user: { ...session(true).user, superAdmin: true }, session: { id: "s1" } });
  expect((await askGate("bo@example.com")).status).toBe(204);
});

it("fails when it cannot know, so Nginx keeps the app closed", async () => {
  getSession.mockRejectedValue(new Error("database away"));
  await expect(askGate()).rejects.toThrow();
});

it.each(["//evil.example/x", "/\\evil.example", "///evil.example"])("never leads to another site: %s", async (path) => {
  expect(new URL((await visit(path))!).origin).toBe("http://localhost:3000");
});

describe("an app with an address of its own", () => {
  const HOST = "shop.example.com";
  const user = { email: "ana@example.com", emailVerified: true };
  const ask = (path: string, cookie = "", host = HOST) => new NextRequest(`http://127.0.0.1:3000${path}`, { headers: { host, cookie } });
  const route = { name: "shop", own_address: true, enabled: true };
  const ticketFor = (more = {}) => makeTicket({ session: "s1", host: HOST, state: "mine", to: "/a?b=1", ...more });
  const useTicket = (ticket: string, state = "mine", host = HOST) => enter(ask(`/api/app/enter?ticket=${ticket}`, `${STATE_COOKIE}=${state}`, host));

  beforeEach(() => {
    vi.useRealTimers();
    getSession.mockResolvedValue({ user, session: { id: "s1" } });
    findFirst.mockResolvedValue({ user });
    listRoutes.mockResolvedValue({ routes: [route], apps: { kind: "tunnel", domain: "example.com" } });
  });

  it("signs in on the address of the app, and comes back to the same page", async () => {
    const first = start(ask("/api/app/start/a%20b/?x=1&y=2"));
    const state = first.cookies.get(STATE_COOKIE)!;
    expect(state).toMatchObject({ httpOnly: true, secure: true, path: "/" });
    const toDashboard = new URL(first.headers.get("location")!);
    expect(toDashboard.origin + toDashboard.pathname).toBe("http://localhost:3000/portslash/open-app");

    const second = await openApp(ask(`/open-app${toDashboard.search}`, "", "localhost:3000"));
    const toApp = new URL(second.headers.get("location")!);
    expect(toApp.origin + toApp.pathname).toBe(`https://${HOST}/.portslash/enter`);

    const third = useTicket(toApp.searchParams.get("ticket")!, state.value);
    expect(third.headers.get("location")).toBe(`https://${HOST}/a%20b/?x=1&y=2`);
    const pass = (third as Awaited<ReturnType<typeof openApp>>).cookies.get(APP_COOKIE)!.value;
    const open = await appGate(ask("/api/app/gate", `${APP_COOKIE}=${pass}`));
    expect([open.status, open.headers.get("x-portslash-user")]).toEqual([204, "ana@example.com"]);
    expect(findFirst.mock.lastCall![0].where).toMatchObject({ id: "s1", expiresAt: { gt: expect.any(Date) } });
  });

  it("keeps the random value of another tab", () => {
    expect(start(ask("/api/app/start/", `${STATE_COOKIE}=mine`)).cookies.get(STATE_COOKIE)!.value).toBe("mine");
  });

  it("refuses a ticket for another app or browser, one that is old, and one that was changed", () => {
    expect(useTicket(ticketFor()).status).toBe(307);
    expect(useTicket(ticketFor(), "theirs").status).toBe(400);
    expect(enter(ask(`/api/app/enter?ticket=${ticketFor()}`)).status).toBe(400);
    expect(useTicket(ticketFor(), "mine", "other.example.com").status).toBe(400);
    expect(useTicket(ticketFor().replace(/^./, "X")).status).toBe(400);
    expect(useTicket("").status).toBe(400);
    expect(useTicket(makePass("s1", HOST)).status).toBe(400);
    const old = ticketFor();
    vi.useFakeTimers({ now: Date.now() + 61_000 });
    expect(useTicket(old).status).toBe(400);
  });

  it.each(["//evil.example/x", "/\\evil.example", "https://evil.example"])("never leads to another site: %s", (to) => {
    expect(new URL(useTicket(ticketFor({ to })).headers.get("location")!).host).toBe(HOST);
  });

  it("gives no ticket for an address that is not an app here, or is off", async () => {
    const visit = async (host: string) => (await openApp(ask(`/open-app?${new URLSearchParams({ host, state: "x", to: "/" })}`))).headers.get("location");
    expect(await visit("evil.example")).toBe("http://localhost:3000/portslash/dashboard");
    listRoutes.mockResolvedValue({ routes: [{ ...route, enabled: false }], apps: { domain: "example.com" } });
    expect(await visit(HOST)).toBe("http://localhost:3000/portslash/dashboard");
    getSession.mockResolvedValue(null);
    expect(await visit(HOST)).toContain("/portslash/login?callbackUrl=%2Fopen-app%3Fhost%3D");
  });

  it("closes the app when the session ended, for another app, and without a cookie", async () => {
    const pass = `${APP_COOKIE}=${makePass("s1", HOST)}`;
    expect((await appGate(ask("/api/app/gate"))).status).toBe(401);
    expect((await appGate(ask("/api/app/gate", pass, "other.example.com"))).status).toBe(401);
    expect((await appGate(ask("/api/app/gate", `${APP_COOKIE}=${ticketFor()}`))).status).toBe(401);
    findFirst.mockResolvedValue(null);
    expect((await appGate(ask("/api/app/gate", pass))).status).toBe(401);
    findFirst.mockRejectedValue(new Error("database away"));
    await expect(appGate(ask("/api/app/gate", pass))).rejects.toThrow();
  });
});

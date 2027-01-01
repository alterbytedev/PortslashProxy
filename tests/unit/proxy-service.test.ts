import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { env } = vi.hoisted(() => ({ env: { PROXY_SOCKET: "" } }));
vi.mock("@/config/env", () => ({ env }));
vi.mock("@/lib/server/prisma", () => ({ prisma: {} }));

import { listRoutes, ProxyDownError, saveRoute } from "@/lib/server/services/proxy.service";

const folder = mkdtempSync(join(tmpdir(), "portslash-"));
let server: Server;
let asked: Record<string, unknown>;
let answer = "";

/** Stands in for services/proxy/ctl.py: one line in, one line out. */
beforeAll(async () => {
  env.PROXY_SOCKET = join(folder, "ctl.sock");
  server = createServer((socket) => socket.on("data", (line) => {
    asked = JSON.parse(line.toString());
    socket.end(answer);
  }));
  await new Promise<void>((resolve) => server.listen(env.PROXY_SOCKET, resolve));
});
afterAll(() => {
  server.close();
  rmSync(folder, { recursive: true });
});

const form = { name: "shop", backend: "4001", access: "login", limited: false, people: [] as string[], more: ["4002", ""] as string[], sticky: true, redirect: true, keepPrefix: false, ownAddress: true, expires: "never" } as const;

it("adds a route, and changes one with its name in the same request", async () => {
  answer = '{"ok":true,"route":{"name":"shop"},"warnings":["open port"]}\n';
  expect((await saveRoute(form)).warnings).toEqual(["open port"]);
  expect(asked).toEqual({ action: "add", name: "shop", backend: "4001", access: "login", people: [], more: ["4002"], sticky: true, keep_prefix: false, own_address: true, max_upload_mb: null, timeout: null, expires_in: null });
  await saveRoute({ ...form, access: "password", user: "ana", expires: "keep" }, "old");
  expect(asked).toMatchObject({ action: "edit", name: "old", new_name: "shop", redirect: true, password: { user: "ana" } });
  expect(asked).not.toHaveProperty("expires_in");
});

it("shows what the proxy refuses at the field of the form", async () => {
  answer = '{"ok":false,"error":"/shop exists already.","field":"new_name"}\n';
  await expect(saveRoute(form, "old")).rejects.toMatchObject({ message: "/shop exists already.", field: "name" });
});

it("says so when the proxy does not answer", async () => {
  answer = "";
  await expect(listRoutes()).rejects.toThrow(ProxyDownError);
  const { PROXY_SOCKET } = env;
  env.PROXY_SOCKET = join(folder, "gone.sock");
  await expect(listRoutes()).rejects.toThrow(ProxyDownError);
  env.PROXY_SOCKET = PROXY_SOCKET;
});

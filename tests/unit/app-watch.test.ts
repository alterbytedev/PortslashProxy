import { beforeEach, expect, it, vi } from "vitest";

const { proxy, notify } = vi.hoisted(() => ({
  proxy: { listRoutes: vi.fn(), getRouteStatus: vi.fn(), ProxyDownError: class extends Error {} },
  notify: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/services/proxy.service", () => proxy);
vi.mock("@/lib/server/services/notification.service", () => ({ notify }));
vi.mock("@/lib/server/services/user.service", () => ({ listAdminIds: async () => ["admin"] }));

import { watchApps } from "@/lib/server/services/app-watch.service";

const route = (name: string, enabled = true) => ({ name, backend: "http://localhost:4001", enabled, own_address: false });
const look = async (up: boolean, enabled = true) => {
  proxy.listRoutes.mockResolvedValue({ routes: [route("shop", enabled)], apps: null });
  proxy.getRouteStatus.mockResolvedValue({ shop: up });
  await watchApps();
};
const titles = () => notify.mock.calls.map(([, told]) => (told as { title: string }).title);

beforeEach(async () => {
  // Turned off forgets what was seen.
  await look(true, false);
  notify.mockClear();
});

it("tells the admins once after two misses, and once when the app is back", async () => {
  await look(true);
  await look(false);
  expect(notify).not.toHaveBeenCalled();
  await look(false);
  await look(false);
  await look(true);
  await look(true);
  expect(titles()).toEqual(["/shop is not responding", "/shop answers again"]);
  expect(notify.mock.calls[0][0]).toEqual(["admin"]);
});

it("stays quiet for one miss, and for an app that never answered", async () => {
  await look(true);
  await look(false);
  await look(true);
  await look(true, false);
  await look(false);
  await look(false);
  await look(false);
  expect(notify).not.toHaveBeenCalled();
});

it("does nothing while the proxy does not answer", async () => {
  proxy.listRoutes.mockRejectedValue(new proxy.ProxyDownError());
  await expect(watchApps()).resolves.toBeUndefined();
});

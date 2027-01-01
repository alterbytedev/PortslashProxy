import { beforeEach, expect, it, vi } from "vitest";

const { proxy, notify } = vi.hoisted(() => ({
  proxy: { listRoutes: vi.fn(), getRouteStatus: vi.fn(), ProxyDownError: class extends Error {} },
  notify: vi.fn(),
}));
/** The notifications that are there, which stay over a restart. */
const told: string[] = [];
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/services/proxy.service", () => proxy);
vi.mock("@/lib/server/services/notification.service", () => ({
  notify,
  findLatestTitle: async (_: string[], titles: string[]) => told.findLast((title) => titles.includes(title)),
}));
vi.mock("@/lib/server/services/user.service", () => ({ listAdminIds: async () => ["admin"] }));

let watchApps: () => Promise<void>;
/** As after a restart of the dashboard: nothing in memory. */
const restart = async () => {
  vi.resetModules();
  ({ watchApps } = await import("@/lib/server/services/app-watch.service"));
};

const route = (name: string, enabled = true) => ({ name, backend: "http://localhost:4001", more: [] as string[], enabled, own_address: false });
const look = async (up: boolean, enabled = true) => {
  proxy.listRoutes.mockResolvedValue({ routes: [route("shop", enabled)], apps: null, services: [] });
  proxy.getRouteStatus.mockResolvedValue({ up: { shop: up }, servers: {}, services: {} });
  await watchApps();
};
const titles = () => notify.mock.calls.map(([, told]) => (told as { title: string }).title);

beforeEach(async () => {
  told.length = 0;
  notify.mockReset().mockImplementation(async (_: string[], { title }: { title: string }) => void told.push(title));
  await restart();
});

it("tells the admins once after two misses, and once when the app is back", async () => {
  await look(true);
  await look(false);
  expect(told).toEqual([]);
  await look(false);
  await look(false);
  await look(true);
  await look(true);
  expect(told).toEqual(["/shop is not responding", "/shop answers again"]);
  expect(notify.mock.calls[0][0]).toEqual(["admin"]);
});

it("stays quiet for one miss, and for a route that is off", async () => {
  await look(true);
  await look(false);
  await look(true);
  await look(false, false);
  await look(false, false);
  expect(told).toEqual([]);
});

it("tells about an app that is down when the dashboard starts, only once", async () => {
  await look(false);
  await look(false);
  expect(told).toEqual(["/shop is not responding"]);
  await restart();
  await look(false);
  await look(false);
  expect(told).toHaveLength(1);
  await restart();
  await look(true);
  expect(told).toEqual(["/shop is not responding", "/shop answers again"]);
});

it("tells about one silent server of several, while the app answers", async () => {
  const look = async (servers: boolean[]) => {
    proxy.listRoutes.mockResolvedValue({ routes: [{ ...route("shop"), more: ["http://192.168.1.20:80"] }], apps: null, services: [] });
    proxy.getRouteStatus.mockResolvedValue({ up: { shop: servers.some(Boolean) }, servers: { shop: servers }, services: {} });
    await watchApps();
  };
  await look([true, false]);
  await look([true, false]);
  await look([true, true]);
  expect(told).toEqual(["Server 192.168.1.20 of /shop is not responding", "Server 192.168.1.20 of /shop answers again"]);
  await look([false, false]);
  await look([false, false]);
  // The app as a whole, and no word about each server too.
  expect(told.slice(2)).toEqual(["/shop is not responding"]);
});

it("tells about a TCP service that stops", async () => {
  proxy.listRoutes.mockResolvedValue({ routes: [], apps: null, services: [{ name: "db", port: 15432, servers: ["localhost:5432"], enabled: true }] });
  proxy.getRouteStatus.mockResolvedValue({ up: {}, servers: {}, services: { db: [false] } });
  await watchApps();
  await watchApps();
  expect(told).toEqual(["Service db is not responding"]);
});

it("does nothing while the proxy does not answer", async () => {
  proxy.listRoutes.mockRejectedValue(new proxy.ProxyDownError());
  await expect(watchApps()).resolves.toBeUndefined();
});

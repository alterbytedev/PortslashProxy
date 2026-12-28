import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";

type Listener = (event: unknown) => void;
const listeners: Record<string, Listener> = {};
const tab = { url: "https://app.example/portslash/dashboard/projects", focus: vi.fn() };
const worker = {
  location: { origin: "https://app.example" },
  addEventListener: (type: string, listener: Listener) => (listeners[type] = listener),
  registration: { showNotification: vi.fn(async () => {}) },
  clients: { matchAll: vi.fn(async () => [tab]), openWindow: vi.fn(async () => {}) },
};
new Function("self", readFileSync("public/sw.js", "utf8"))(worker);

async function emit(type: string, event: object) {
  let done: unknown;
  listeners[type]({ ...event, waitUntil: (work: unknown) => (done = work) });
  await done;
}
const press = (href: string) => emit("notificationclick", { notification: { close: vi.fn(), data: { href } } });

beforeEach(() => vi.clearAllMocks());

it("handles only a pushed message and a press on it", () => {
  expect(Object.keys(listeners)).toEqual(["push", "notificationclick"]);
});

it("shows the title and keeps the address", async () => {
  await emit("push", { data: { json: () => ({ title: "Done", href: "/dashboard" }) } });
  expect(worker.registration.showNotification).toHaveBeenCalledWith("Done", expect.objectContaining({ data: { href: "/dashboard" } }));
});

it("goes to the tab that shows the page, else opens one", async () => {
  await press("/dashboard/projects");
  expect(tab.focus).toHaveBeenCalled();
  expect(worker.clients.openWindow).not.toHaveBeenCalled();
  await press("/dashboard/settings");
  expect(worker.clients.openWindow).toHaveBeenCalledWith("https://app.example/portslash/dashboard/settings");
});

it("never opens another site", async () => {
  await press("https://evil.example/x");
  expect(worker.clients.openWindow).toHaveBeenCalledWith("https://app.example/portslash/dashboard");
});

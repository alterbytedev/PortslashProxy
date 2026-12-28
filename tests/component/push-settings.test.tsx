import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { KeepPushDevice, PushSettings } from "@/components/dashboard/PushSettings";

vi.hoisted(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
});

const actions = vi.hoisted(() => ({
  savePushDevice: vi.fn(async (): Promise<{ success?: boolean; error?: string }> => ({ success: true })),
  removePushDevice: vi.fn(async () => ({ success: true })),
  sendTestPush: vi.fn(async () => ({ success: true })),
}));
vi.mock("@/lib/server/push-actions", () => actions);

const device = { endpoint: "https://fcm.googleapis.com/fcm/send/a", p256dh: "p", auth: "a" };
const subscription = {
  endpoint: device.endpoint,
  toJSON: () => ({ endpoint: device.endpoint, keys: { p256dh: "p", auth: "a" } }),
  unsubscribe: vi.fn(async () => true),
};
let current: typeof subscription | null;
const registration = {
  pushManager: {
    getSubscription: async () => current,
    subscribe: vi.fn(async () => (current = subscription)),
  },
};
const notification = { permission: "default", requestPermission: vi.fn(async () => (notification.permission = "granted")) };

let container: HTMLDivElement;
let root: Root;

const show = () => act(async () => root.render(<PushSettings publicKey="key" />));
const press = (label: string) =>
  act(async () => [...container.querySelectorAll("button")].find((button) => button.textContent === label)!.click());

beforeEach(() => {
  vi.clearAllMocks();
  current = null;
  notification.permission = "default";
  vi.stubGlobal("Notification", notification);
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { register: vi.fn(), ready: Promise.resolve(registration), getRegistration: async () => registration },
  });
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it("asks for permission only after a press, then turns on and off", async () => {
  await show();
  expect(notification.requestPermission).not.toHaveBeenCalled();
  await press("Turn on");
  expect(actions.savePushDevice).toHaveBeenCalledWith(device);
  await press("Send a test");
  expect(actions.sendTestPush).toHaveBeenCalledWith(device.endpoint);
  await press("Turn off");
  expect(actions.removePushDevice).toHaveBeenCalledWith(device.endpoint);
  expect(subscription.unsubscribe).toHaveBeenCalled();
});

it("stays off in the browser when the server refuses the device", async () => {
  actions.savePushDevice.mockResolvedValueOnce({ error: "No" });
  await show();
  await press("Turn on");
  expect(subscription.unsubscribe).toHaveBeenCalled();
});

it("says how to allow it after a refusal", async () => {
  notification.permission = "denied";
  await show();
  expect(container.textContent).toContain("Notifications are blocked for this site");
  expect(container.querySelector("button")).toBeNull();
});

it("says to install the app first on an iPhone", async () => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone");
  await show();
  expect(container.textContent).toContain("Add to Home Screen");
  vi.restoreAllMocks();
});

it("saves a device again that the browser has", async () => {
  notification.permission = "granted";
  current = subscription;
  await act(async () => root.render(<KeepPushDevice />));
  expect(actions.savePushDevice).toHaveBeenCalledWith(device);
});

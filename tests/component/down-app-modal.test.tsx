import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { DownAppModal } from "@/components/dashboard/routes/DownAppModal";
import type { ProxyRoute } from "@/lib/types";

const route = (name: string, backend: string) => ({ name, backend, more: [] as string[], own_address: false }) as ProxyRoute;

// jsdom has no dialogs.
HTMLDialogElement.prototype.showModal = function () { this.open = true; };
HTMLDialogElement.prototype.close = function () { this.open = false; };

let root: Root;
let container: HTMLElement;
const show = (one: ProxyRoute, up = false, servers?: boolean[]) =>
  act(async () => root.render(<DownAppModal route={one} apps={null} up={up} servers={servers} checking={false} onCheck={vi.fn()} onClose={vi.fn()} onEdit={vi.fn()} />));
const text = () => document.body.textContent;

beforeEach(() => {
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

it("names the app and its port, with commands for this server", async () => {
  await show(route("shop", "http://localhost:4001"));
  expect(text()).toContain("/shop is not responding");
  expect(text()).toContain("localhost:4001");
  expect(text()).toContain("sudo ss -ltnp 'sport = :4001'");
  expect(text()).toContain("curl -I http://localhost:4001");
});

it("speaks of the network for an app on another device", async () => {
  await show(route("nas", "https://192.168.1.20"));
  expect(text()).toContain("Let it listen on the network");
  expect(text()).toContain("sudo ss -ltnp 'sport = :443'");
  expect(text()).toContain("curl -kI https://192.168.1.20");
});

it("says so when the app answers again, without the steps", async () => {
  await show(route("shop", "http://localhost:4001"), true);
  expect(text()).toContain("/shop answers again");
  expect(text()).not.toContain("sudo ss");
});

it("draws the way to the silent server of several, while the app answers", async () => {
  await show({ ...route("shop", "http://localhost:4001"), more: ["http://192.168.1.20:8080"] }, true, [true, false]);
  expect(text()).toContain("/shop: a server is not responding");
  expect(text()).toContain("Visitors notice nothing");
  expect(text()).toContain("curl -I http://192.168.1.20:8080");
});

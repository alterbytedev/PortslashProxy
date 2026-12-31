import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { DownApps } from "@/components/dashboard/routes/DownApps";
import type { ProxyRoute } from "@/lib/types";

const route = (name: string, backend: string) => ({ name, backend, own_address: false }) as ProxyRoute;

let root: Root;
let container: HTMLElement;
const show = (...routes: ProxyRoute[]) =>
  act(async () => root.render(<DownApps routes={routes} apps={null} checking={false} onCheck={vi.fn()} onEdit={vi.fn()} />));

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
  expect(container.textContent).toContain("/shop is not responding");
  expect(container.textContent).toContain("localhost:4001");
  expect(container.textContent).toContain("sudo ss -ltnp 'sport = :4001'");
  expect(container.textContent).toContain("curl -I http://localhost:4001");
});

it("speaks of the network for an app on another device", async () => {
  await show(route("nas", "https://192.168.1.20"), route("shop", "http://localhost:4001"));
  expect(container.textContent).toContain("2 apps are not responding");
  expect(container.textContent).toContain("Let it listen on the network");
  expect(container.textContent).toContain("sudo ss -ltnp 'sport = :443'");
  expect(container.textContent).toContain("curl -kI https://192.168.1.20");
});

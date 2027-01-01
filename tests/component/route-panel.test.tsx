import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { saveRoute } = vi.hoisted(() => ({ saveRoute: vi.fn<(oldName: string | null, form: FormData) => Promise<{ success: boolean }>>() }));
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
const { saveService } = vi.hoisted(() => ({ saveService: vi.fn<(oldName: string | null, form: FormData) => Promise<{ success: boolean }>>() }));
vi.mock("@/lib/server/route-actions", () => ({ saveRoute, testBackend: vi.fn() }));
vi.mock("@/lib/server/service-actions", () => ({ saveService }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => undefined, useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>, useLinkStatus: () => ({ pending: false }) }));

import { RoutePanel } from "@/components/dashboard/routes/RoutePanel";
import { apiFetch } from "@/lib/api";
import type { AppsDomain, ProxyRoute, ProxySettings } from "@/lib/types";

const settings: ProxySettings = { access: "login", max_upload_mb: 50, timeout: 60, tunnel_port: 8080, https_port: null };
const streams = { ready: true, host: "203.0.113.5", lowestPort: 1, firewall: "ufw" as const };
const domain: AppsDomain = { kind: "tunnel", domain: "example.com" };
const shop: ProxyRoute = {
  name: "shop", backend: "http://localhost:4001", access: "login", password: null, people: [], more: [], sticky: false, keep_prefix: true, own_address: false,
  enabled: true, max_upload_mb: null, timeout: null, expires_at: null, old_names: [],
  connect_timeout: null, request_buffering: true, buffering: false, headers: [],
};

// jsdom has no dialogs.
HTMLDialogElement.prototype.showModal = function () { this.open = true; };
HTMLDialogElement.prototype.close = function () { this.open = false; };

let root: Root;
let container: HTMLElement;

// The panel is drawn at the end of the page, outside the container.
const radio = (value: "true" | "false") => document.querySelector<HTMLInputElement>(`input[name="ownAddress"][value="${value}"]`)!;
const basePath = () => document.querySelector<HTMLInputElement>('input[name="keepPrefix"]');
const render = (panel: React.ReactElement) =>
  root.render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{panel}</QueryClientProvider>);
const show = (apps: AppsDomain | null, route?: ProxyRoute) =>
  act(async () => render(<RoutePanel streams={streams} open onClose={() => undefined} route={route} settings={settings} apps={apps} origin="https://home.test" />));
const click = (element: HTMLElement) => act(async () => element.click());
const submit = () => act(async () => document.querySelector("form")!.requestSubmit());

beforeEach(() => {
  // jsdom has none. A form with an error looks for its field with it.
  vi.stubGlobal("CSS", { escape: (text: string) => text });
  saveRoute.mockReset().mockResolvedValue({ success: true });
  saveService.mockReset().mockResolvedValue({ success: true });
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

it("starts a new route on its own address when there is a domain", async () => {
  await show(domain);
  expect(radio("true").checked).toBe(true);
  expect(basePath()).toBeNull();
  expect(document.body.textContent).toContain("https://shop.example.com/");
});

it("starts on the shared address without a domain, and leads to the settings", async () => {
  await show(null);
  expect(radio("false").checked).toBe(true);
  expect(radio("true").disabled).toBe(true);
  expect(document.querySelector('a[href="/dashboard/platform/server"]')?.textContent).toContain("Set up a domain");
});

it("keeps the address and the base path of a route that exists", async () => {
  await show(domain, shop);
  expect(radio("false").checked).toBe(true);
  await submit();
  const [oldName, form] = saveRoute.mock.calls[0];
  expect(oldName).toBe("shop");
  expect(form.get("ownAddress")).toBe("false");
  expect(form.get("keepPrefix")).toBe("true");
});

it("asks for a base path only on the shared address, and remembers the answer", async () => {
  await show(domain, { ...shop, keep_prefix: false });
  await click(basePath()!);
  await click(radio("true"));
  expect(basePath()).toBeNull();
  await click(radio("false"));
  expect(basePath()!.checked).toBe(true);
  await click(radio("true"));
  await submit();
  expect(saveRoute.mock.calls[0][1].get("ownAddress")).toBe("true");
  expect(saveRoute.mock.calls[0][1].get("keepPrefix")).toBeNull();
});

it("fills in the port of an app that runs", async () => {
  await act(async () =>
    render(<RoutePanel streams={streams} open onClose={() => undefined} settings={settings} apps={null} origin="https://home.test" running={[{ port: 4001, program: "node" }]} />)
  );
  const pick = [...document.querySelectorAll("button")].find((button) => button.textContent === "4001node")!;
  await click(pick);
  expect(pick.getAttribute("aria-pressed")).toBe("true");
  expect(document.querySelector<HTMLInputElement>('input[name="backend"]')!.value).toBe("4001");
});

it("has no base path for the route on /", async () => {
  await show(domain, { ...shop, name: "", keep_prefix: false });
  expect(basePath()).toBeNull();
});

const limit = () => document.querySelector<HTMLInputElement>('input[name="limited"]')!;
/** Lets the answer with the accounts arrive. */
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));

it("sends the chosen people, without an account that was removed", async () => {
  vi.mocked(apiFetch).mockResolvedValue(["Ann@example.com", "bob@example.com"]);
  await show(domain, { ...shop, people: ["ann@example.com", "gone@example.com"] });
  await settle();
  expect(limit().checked).toBe(true);
  await submit();
  expect(saveRoute.mock.calls[0][1].get("limited")).toBe("true");
  expect(saveRoute.mock.calls[0][1].getAll("people")).toEqual(["ann@example.com"]);
});

it("keeps the people when the accounts do not come", async () => {
  vi.mocked(apiFetch).mockRejectedValue(new Error("down"));
  await show(domain, { ...shop, people: ["ann@example.com"] });
  await settle();
  await submit();
  expect(saveRoute.mock.calls[0][1].getAll("people")).toEqual(["ann@example.com"]);
});

it("does not save an empty list of some people", async () => {
  vi.mocked(apiFetch).mockResolvedValue(["ann@example.com"]);
  await show(domain, shop);
  await click(limit());
  await settle();
  await submit();
  expect(saveRoute).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain("Choose at least one person");
});

const button = (label: string) => [...document.querySelectorAll("button")].find((each) => (each.getAttribute("aria-label") ?? each.textContent?.trim()) === label)!;

it("adds and removes servers, and asks about one server per visitor only with several", async () => {
  await show(domain, shop);
  const sticky = () => document.querySelector<HTMLInputElement>('input[name="sticky"]');
  expect(sticky()).toBeNull();
  await click(button("Add another server"));
  expect(document.querySelector('input[aria-label="Server 2"]')).not.toBeNull();
  await click(sticky()!);
  await submit();
  expect(saveRoute.mock.calls[0][1].get("sticky")).toBe("true");
  await click(button("Remove server 2"));
  expect(sticky()).toBeNull();
});

it("sends the servers of a route that has them", async () => {
  await show(domain, { ...shop, more: ["http://localhost:4002", "http://192.168.1.20:80"] });
  await submit();
  expect(saveRoute.mock.calls[0][1].getAll("more")).toEqual(["http://localhost:4002", "http://192.168.1.20:80"]);
});

/** Types into a field as a person does, so React hears of it. */
const type = (field: HTMLInputElement | HTMLTextAreaElement, text: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")!.set!.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
const field = <T extends HTMLElement = HTMLInputElement>(selector: string) => document.querySelector<T>(selector)!;

it("changes the form for TCP or UDP, and starts closed to all but chosen addresses", async () => {
  await show(domain);
  await click(document.querySelectorAll<HTMLInputElement>('input[name="kind"]')[1]);
  expect(document.querySelector('input[name="ownAddress"]')).toBeNull();
  expect(document.querySelector('input[name="access"]')).toBeNull();
  expect(field('input[name="who"][value="only"]').checked).toBe(true);
  await type(field('input[name="name"]'), "db");
  await type(field('input[name="port"]'), "15432");
  expect(document.body.textContent).toContain("203.0.113.5:15432");
  await type(field('input[name="servers"]'), "5432");
  await submit();
  expect(saveService).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain("Enter at least one IP address");
  await type(field<HTMLTextAreaElement>('textarea[name="allow"]'), "203.0.113.9");
  await submit();
  expect(saveService.mock.calls[0][1].get("allow")).toBe("203.0.113.9");
  expect(saveRoute).not.toHaveBeenCalled();
});

it("says what is needed for the port to be reached on this server", async () => {
  await act(async () =>
    render(<RoutePanel streams={{ ...streams, lowestPort: 1024, firewall: "firewalld" }} open onClose={() => undefined} settings={settings} apps={null} origin="https://home.test" />)
  );
  await click(document.querySelectorAll<HTMLInputElement>('input[name="kind"]')[1]);
  await type(field('input[name="port"]'), "5353");
  expect(document.body.textContent).toContain("Cloud or router firewall?");
  expect(document.body.textContent).toContain("use port 1024 or higher");
  expect(document.body.textContent).toContain("--add-port=5353/tcp");
  expect(document.body.textContent).toContain("nc -vz 203.0.113.5 5353");
});

it("starts the advanced settings of a new route as before, each with a help button", async () => {
  await show(domain);
  const box = (name: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
  expect([box("requestBuffering").checked, box("buffering").checked, box("connectTimeout").value]).toEqual([true, false, ""]);
  expect(document.querySelectorAll('button[aria-label^="Help: "]')).toHaveLength(7);
});

it("keeps the advanced settings of a route", async () => {
  await show(domain, { ...shop, buffering: true, request_buffering: false, connect_timeout: 9, headers: [{ name: "X-Api-Key", value: "k1" }] });
  await submit();
  const form = saveRoute.mock.calls[0][1];
  expect([form.get("buffering"), form.get("requestBuffering"), form.get("connectTimeout")]).toEqual(["true", null, "9"]);
  expect([form.getAll("headerName"), form.getAll("headerValue")]).toEqual([["X-Api-Key"], ["k1"]]);
});

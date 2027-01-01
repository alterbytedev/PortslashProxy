import "server-only";

import { connect } from "node:net";
import { env } from "@/config/env";
import { RuleError } from "@/lib/server/rules";
import type { AppsDomain, Firewall, ProxyRoute, ProxySettings, RouteStatuses, RunningApp, ServerAddress, StreamService } from "@/lib/types";
import type { AddressForm, AppsForm, DefaultsForm } from "@/lib/validation/server";
import type { RouteForm } from "@/lib/validation/route";
import type { ServiceForm } from "@/lib/validation/service";

/** Nginx tests its settings and reloads before the answer comes, and a first certificate takes a while. */
const PATIENCE_MS = 280_000;

/** What the proxy calls a field, and what the form calls it. */
const FIELDS: Readonly<Record<string, string>> = {
  new_name: "name",
  max_upload_mb: "maxUploadMb",
  expires_in: "expires",
  keep_prefix: "keepPrefix",
  own_address: "ownAddress",
  connect_timeout: "connectTimeout",
  request_buffering: "requestBuffering",
  headers: "headerName",
};

/** portslash-ctl does not run, or this dashboard may not use it. */
export class ProxyDownError extends RuleError {
  constructor(cause: unknown) {
    super("The proxy service does not answer. On the server, look at: systemctl status portslash-ctl.socket");
    this.cause = cause;
  }
}

/** One line of JSON to portslash-ctl, and one back. See docs/ai/proxy.md */
async function ask<T>(request: Record<string, unknown>): Promise<T> {
  const text = await new Promise<string>((resolve, reject) => {
    const parts: Buffer[] = [];
    const socket = connect(env.PROXY_SOCKET, () => socket.write(`${JSON.stringify(request)}\n`));
    socket.setTimeout(PATIENCE_MS, () => socket.destroy(new Error("portslash-ctl took too long")));
    socket.on("data", (part: Buffer) => parts.push(part));
    socket.on("end", () => resolve(Buffer.concat(parts).toString()));
    socket.on("error", (error) => reject(new ProxyDownError(error)));
  });
  if (!text) throw new ProxyDownError(new Error("portslash-ctl gave no answer"));
  const answer = JSON.parse(text) as ({ ok: true } & T) | { ok: false; error: string; field: string | null };
  if (answer.ok) return answer;
  throw new RuleError(answer.error, answer.field ? (FIELDS[answer.field] ?? answer.field) : undefined);
}

export function listRoutes() {
  return ask<{
    routes: ProxyRoute[];
    settings: ProxySettings;
    address: ServerAddress | null;
    /** Null: every app is below a path. */
    apps: AppsDomain | null;
    services: StreamService[];
    /** Whether setup.sh prepared Nginx for TCP and UDP. */
    streams_ready: boolean;
    /** Lower ports are kept for root, which Nginx may not have. */
    lowest_port: number;
    firewall: Firewall;
    /** The address of this server on its network. */
    server_ip: string;
    /** Until when someone has to open the new address, as Unix counts. */
    pending_until: number | null;
  }>({ action: "list" });
}

/** Whether each route and its servers answer, by the name of the route. */
export async function getRouteStatus(): Promise<RouteStatuses> {
  const { up, servers, services } = await ask<RouteStatuses>({ action: "status" });
  return { up, servers, services };
}

/** Web apps on this server that have no route yet. */
export async function listRunningApps() {
  return (await ask<{ apps: RunningApp[] }>({ action: "running" })).apps;
}

export async function testBackend(backend: string) {
  return (await ask<{ up: boolean }>({ action: "test-backend", backend })).up;
}

type Changed = { route: ProxyRoute; warnings: string[] };

/** `oldName`: the route that changes. Left out: a new one. */
export function saveRoute(form: RouteForm, oldName?: string) {
  const fields = {
    backend: form.backend,
    more: form.more.filter(Boolean),
    sticky: form.sticky,
    access: form.access,
    // Another kind of access keeps the list, for when it is "login" again.
    ...(form.access === "login" && { people: form.limited ? form.people : [] }),
    // Without a password, the proxy keeps the one there is, or says that it needs one.
    ...(form.access === "password" && { password: { user: form.user ?? "", ...(form.password && { password: form.password }) } }),
    keep_prefix: form.keepPrefix,
    own_address: form.ownAddress,
    max_upload_mb: form.maxUploadMb ?? null,
    timeout: form.timeout ?? null,
    connect_timeout: form.connectTimeout ?? null,
    request_buffering: form.requestBuffering,
    buffering: form.buffering,
    headers: form.headerName.flatMap((name, at) => (name ? [{ name, value: form.headerValue[at] }] : [])),
    ...(form.expires !== "keep" && { expires_in: form.expires === "never" ? null : Number(form.expires) }),
  };
  return ask<Changed>(
    oldName === undefined
      ? { action: "add", name: form.name, ...fields }
      : { action: "edit", name: oldName, new_name: form.name, redirect: form.redirect, ...fields }
  );
}

export function setRouteEnabled(name: string, enabled: boolean) {
  return ask<Changed>({ action: "edit", name, enabled });
}

export function removeRoute(name: string) {
  return ask<Changed>({ action: "remove", name });
}

type ChangedService = { service: StreamService; warnings: string[] };

/** `oldName`: the service that changes. Left out: a new one. */
export function saveService(form: ServiceForm, oldName?: string) {
  const fields = {
    protocol: form.protocol,
    port: form.port,
    servers: form.servers.filter(Boolean),
    ...(form.who === "anyone" ? { anyone: true } : { allow: (form.allow ?? "").split(/[\s,]+/).filter(Boolean) }),
  };
  return ask<ChangedService>(oldName === undefined ? { action: "service-add", name: form.name, ...fields } : { action: "service-edit", name: oldName, new_name: form.name, ...fields });
}

export function setServiceEnabled(name: string, enabled: boolean) {
  return ask<ChangedService>({ action: "service-edit", name, enabled });
}

export function removeService(name: string) {
  return ask<ChangedService>({ action: "service-remove", name });
}

export function saveDefaults({ access, maxUploadMb, timeout }: Partial<DefaultsForm>) {
  return ask<Changed>({ action: "settings", access, max_upload_mb: maxUploadMb, timeout });
}

/** Without a form, the domain goes away. */
export async function saveApps(form?: AppsForm) {
  await ask({ action: "apps", domain: form?.domain ?? null, kind: form?.appsKind });
}

/** Whether names below the domain for apps lead to this server. */
export async function testApps() {
  return (await ask<{ works: boolean }>({ action: "test-apps" })).works;
}

/** The new address goes away after two minutes, unless `confirmAddress` gets the token. Null: nothing changed. */
export function changeAddress({ kind, address }: AddressForm) {
  return ask<{ url: string; token: string | null }>({ action: "address", kind, address });
}

export async function confirmAddress(token: string) {
  return (await ask<{ confirmed: boolean }>({ action: "confirm-address", token })).confirmed;
}

/** All routes and their settings, with the scrambled passwords. */
export async function exportRoutes() {
  return (await ask<{ file: unknown }>({ action: "export" })).file;
}

export function importRoutes(file: unknown) {
  return ask<Changed>({ action: "import", file });
}

/** Whether this is the key of the wizard, and the wizard was not finished. */
export async function isSetupOpen(key: string) {
  return (await ask<{ open: boolean }>({ action: "setup-check", token: key })).open;
}

export async function closeSetup() {
  await ask({ action: "setup-close" });
}

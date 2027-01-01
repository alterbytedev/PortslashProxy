import type { AppsDomain, ProxyRoute, ServerAddress } from "./types";

/** The name of an app with an address of its own. The same as `app_host` in services/proxy/address.py */
export const getAppHost = (apps: AppsDomain, name: string) => `${name}.${apps.domain}`;

type Placed = Pick<ProxyRoute, "name" | "own_address">;

/** Where people open a route. */
export function getRouteAddress(origin: string, apps: AppsDomain | null, { name, own_address }: Placed): string {
  if (own_address && apps) return `https://${getAppHost(apps, name)}/`;
  return `${origin}/${name && `${name}/`}`;
}

/** The short form, for lists and the activity. */
export function getRouteLabel(apps: AppsDomain | null, { name, own_address }: Placed): string {
  return own_address && apps ? getAppHost(apps, name) : `/${name}`;
}

/** What people put before the port of a TCP or UDP service. A tunnel only carries web pages, so then it is the server itself. */
export const getServiceHost = (address: ServerAddress | null, serverIp: string) => (address && address.kind !== "tunnel" ? new URL(address.url).hostname : serverIp);

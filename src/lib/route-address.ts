import type { AppsDomain, ProxyRoute } from "./types";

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

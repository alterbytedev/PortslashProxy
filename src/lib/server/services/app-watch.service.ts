import "server-only";

import { getRouteLabel } from "@/lib/route-address";
import { findLatestTitle, notify } from "@/lib/server/services/notification.service";
import { getRouteStatus, listRoutes, ProxyDownError } from "@/lib/server/services/proxy.service";
import { listAdminIds } from "@/lib/server/services/user.service";
import type { AppsDomain, ProxyRoute } from "@/lib/types";

/** Checks in a row without an answer before anyone hears of it, so a restart of an app stays quiet. */
const MISSES = 2;

/** `told`: the admins heard that it does not answer. */
type Seen = { told: boolean; misses: number };
const seen = new Map<string, Seen>();

const stoppedTitle = (label: string) => `${label} is not responding`;
const backTitle = (label: string) => `${label} answers again`;

async function look(route: ProxyRoute, apps: AppsDomain | null, up: boolean, admins: string[]): Promise<void> {
  const label = getRouteLabel(apps, route);
  // After a restart of the dashboard, the notifications say what the admins heard already.
  const before = seen.get(route.name) ?? {
    told: (await findLatestTitle(admins, [stoppedTitle(label), backTitle(label)])) === stoppedTitle(label),
    misses: 0,
  };
  const misses = up ? 0 : before.misses + 1;
  const told = !up && (before.told || misses >= MISSES);
  seen.set(route.name, { told: up ? false : told, misses });

  if (told && !before.told) {
    await notify(admins, { title: stoppedTitle(label), text: `Nothing answers at ${route.backend}. Start the app, or turn the route off.`, href: "/dashboard" });
  } else if (up && before.told) {
    await notify(admins, { title: backTitle(label), href: "/dashboard" });
  }
}

/** Tells the admins when an app stops answering, and when it answers again. Runs every minute, see config/cron.ts. */
export async function watchApps(): Promise<void> {
  const asked = await Promise.all([listRoutes(), getRouteStatus()]).catch((error: unknown) => {
    // The page Routes says so itself, and the next run tries again.
    if (error instanceof ProxyDownError) return null;
    throw error;
  });
  if (!asked) return;
  const [{ routes, apps }, up] = asked;
  const watched = routes.filter(({ enabled, name }) => enabled && up[name] !== undefined);
  for (const name of seen.keys()) if (!watched.some((route) => route.name === name)) seen.delete(name);
  if (watched.length === 0) return;

  const admins = await listAdminIds();
  await Promise.all(watched.map((route) => look(route, apps, up[route.name], admins)));
}

import "server-only";

import { getRouteLabel } from "@/lib/route-address";
import { findLatestTitle, notify } from "@/lib/server/services/notification.service";
import { getRouteStatus, listRoutes, ProxyDownError } from "@/lib/server/services/proxy.service";
import { listAdminIds } from "@/lib/server/services/user.service";
import type { AppsDomain, ProxyRoute, StreamService } from "@/lib/types";

/** Checks in a row without an answer before anyone hears of it, so a restart of an app stays quiet. */
const MISSES = 2;

/** `told`: the admins heard that it does not answer. */
type Seen = { told: boolean; misses: number };
const seen = new Map<string, Seen>();

const stoppedTitle = (what: string) => `${what} is not responding`;
const backTitle = (what: string) => `${what} answers again`;

/** One thing that answers or not: a whole app, or one of several servers behind it. */
interface Watched {
  key: string;
  up: boolean;
  /** "shop", or "Server 192.168.1.20:80 of shop" */
  what: string;
  hint: string;
}

async function look({ key, up, what, hint }: Watched, admins: string[]): Promise<void> {
  // After a restart of the dashboard, the notifications say what the admins heard already.
  const before = seen.get(key) ?? {
    told: (await findLatestTitle(admins, [stoppedTitle(what), backTitle(what)])) === stoppedTitle(what),
    misses: 0,
  };
  const misses = up ? 0 : before.misses + 1;
  const told = !up && (before.told || misses >= MISSES);
  seen.set(key, { told: up ? false : told, misses });

  if (told && !before.told) {
    await notify(admins, { title: stoppedTitle(what), text: hint, href: "/dashboard" });
  } else if (up && before.told) {
    await notify(admins, { title: backTitle(what), href: "/dashboard" });
  }
}

/** The app, and each of its servers when it has several: one that stops goes unnoticed by visitors. */
function listWatched(route: ProxyRoute, apps: AppsDomain | null, up: boolean, servers: boolean[] = []): Watched[] {
  const label = getRouteLabel(apps, route);
  const every = [route.backend, ...route.more];
  return [
    { key: route.name, up, what: label, hint: `Nothing answers at ${every.join(" or ")}. Start the app, or turn the route off.` },
    ...servers.map((answers, index) => ({
      key: `${route.name} ${every[index]}`,
      // With all of them gone, the app itself says it.
      up: answers || !up,
      what: `Server ${new URL(every[index]).host} of ${label}`,
      hint: "The other servers take over. Start this one, or remove it from the route.",
    })),
  ];
}

/** The same for a TCP service. */
function listWatchedService({ name, port, servers }: StreamService, answers: boolean[]): Watched[] {
  const up = answers.some(Boolean);
  return [
    { key: `service ${name}`, up, what: `Service ${name}`, hint: `Nothing answers behind port ${port}, at ${servers.join(" or ")}.` },
    ...(servers.length < 2 ? [] : answers).map((answer, index) => ({
      key: `service ${name} ${servers[index]}`,
      up: answer || !up,
      what: `Server ${servers[index]} of service ${name}`,
      hint: "The other servers take over. Start this one, or remove it from the service.",
    })),
  ];
}

/** Tells the admins when an app stops answering, and when it answers again. Runs every minute, see config/cron.ts. */
export async function watchApps(): Promise<void> {
  const asked = await Promise.all([listRoutes(), getRouteStatus()]).catch((error: unknown) => {
    // The page Routes says so itself, and the next run tries again.
    if (error instanceof ProxyDownError) return null;
    throw error;
  });
  if (!asked) return;
  const [{ routes, apps, services }, { up, servers, services: answers }] = asked;
  const watched = routes.filter(({ enabled, name }) => enabled && up[name] !== undefined);
  const things = [
    ...watched.flatMap((route) => listWatched(route, apps, up[route.name], servers[route.name])),
    ...services.filter(({ enabled, name }) => enabled && answers[name]).flatMap((service) => listWatchedService(service, answers[service.name])),
  ];
  for (const key of seen.keys()) if (!things.some((thing) => thing.key === key)) seen.delete(key);
  if (things.length === 0) return;

  const admins = await listAdminIds();
  await Promise.all(things.map((thing) => look(thing, admins)));
}

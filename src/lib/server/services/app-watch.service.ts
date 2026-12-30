import "server-only";

import { getRouteLabel } from "@/lib/route-address";
import { notify, type NewNotification } from "@/lib/server/services/notification.service";
import { getRouteStatus, listRoutes, ProxyDownError } from "@/lib/server/services/proxy.service";
import { listAdminIds } from "@/lib/server/services/user.service";

/** Checks in a row without an answer before anyone hears of it, so a restart of an app stays quiet. */
const MISSES = 2;

/** "waiting": no answer yet since this server started looking, so it is no news. */
type Seen = { state: "up" | "missing" | "told" | "waiting"; misses: number };
const seen = new Map<string, Seen>();

/**
 * Tells the admins when an app stops answering, and when it answers again. What was seen is only in memory: after a
 * restart of the dashboard, an app that is down already stays quiet. Runs every minute, see config/cron.ts.
 */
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

  const news: NewNotification[] = [];
  for (const route of watched) {
    const before = seen.get(route.name);
    const misses = up[route.name] ? 0 : (before?.misses ?? 0) + 1;
    let state: Seen["state"] = "up";
    if (!up[route.name]) {
      if (!before || before.state === "waiting") state = "waiting";
      else state = before.state === "told" || misses >= MISSES ? "told" : "missing";
    }
    seen.set(route.name, { state, misses });

    const stopped = state === "told" && before?.state !== "told";
    const back = state === "up" && before?.state === "told";
    if (!stopped && !back) continue;
    const label = getRouteLabel(apps, route);
    news.push({
      title: stopped ? `${label} is not responding` : `${label} answers again`,
      text: stopped ? `Nothing answers at ${route.backend}. Start the app, or turn the route off.` : undefined,
      href: "/dashboard",
    });
  }
  if (news.length === 0) return;
  const admins = await listAdminIds();
  await Promise.all(news.map((one) => notify(admins, one)));
}

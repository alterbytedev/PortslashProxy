"use server";

import { revalidatePath } from "next/cache";
import { parseForm, type ActionResult } from "@/lib/forms";
import { getRouteLabel } from "@/lib/route-address";
import { backendSchema, routeSchema } from "@/lib/validation/route";
import type { ProxyRoute } from "@/lib/types";
import { showRules, withActionPermission } from "./action-helpers";
import * as proxy from "./services/proxy.service";
import { logSecurity } from "./services/security-log.service";

/** Looks up the domain only for a route that uses it. */
const getLabel = async (route: ProxyRoute) => getRouteLabel(route.own_address ? (await proxy.listRoutes()).apps : null, route);

/** `oldName`: the route that changes, or null for a new one. The answer has the warnings of the proxy. */
export async function saveRoute(oldName: string | null, formData: FormData): Promise<ActionResult> {
  return withActionPermission(["platform:site"], (actor) =>
    showRules(async () => {
      const parsed = parseForm(routeSchema, formData);
      if (!parsed.success) return parsed;
      const { route, warnings } = await proxy.saveRoute(parsed.data, oldName === null ? undefined : String(oldName));
      const renamed = oldName !== null && oldName !== route.name ? `, was /${oldName}` : "";
      const only = route.access === "login" && route.people.length > 0 ? ` for ${route.people.join(", ")}` : "";
      await logSecurity(oldName === null ? "route.added" : "route.changed", actor, {
        detail: `${await getLabel(route)} to ${[route.backend, ...route.more].join(" and ")}, ${route.access}${only}${renamed}`,
      });
      revalidatePath("/dashboard");
      return { success: true, data: warnings };
    })
  );
}

export async function setRouteEnabled(name: string, enabled: boolean): Promise<ActionResult> {
  return withActionPermission(["platform:site"], (actor) =>
    showRules(async () => {
      const { route, warnings } = await proxy.setRouteEnabled(String(name), enabled === true);
      await logSecurity(enabled === true ? "route.on" : "route.off", actor, { detail: await getLabel(route) });
      revalidatePath("/dashboard");
      return { success: true, data: warnings };
    })
  );
}

export async function removeRoute(name: string): Promise<ActionResult> {
  return withActionPermission(["platform:site"], (actor) =>
    showRules(async () => {
      const { route } = await proxy.removeRoute(String(name));
      await logSecurity("route.removed", actor, { detail: await getLabel(route) });
      revalidatePath("/dashboard");
    })
  );
}

/** Whether something answers at this address now. */
export async function testBackend(backend: string): Promise<ActionResult> {
  return withActionPermission(["platform:site"], () =>
    showRules(async () => {
      const parsed = backendSchema.safeParse(backend);
      if (!parsed.success) return { error: parsed.error.issues[0].message };
      return (await proxy.testBackend(parsed.data)) ? { success: true } : { error: "Nothing answers there now. Is the app running, and is the port right? You can still save it." };
    })
  );
}

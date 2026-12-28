"use server";

import { revalidatePath } from "next/cache";
import { parseForm, type ActionResult } from "@/lib/forms";
import { backendSchema, routeSchema } from "@/lib/validation/route";
import { showRules, withActionPermission } from "./action-helpers";
import * as proxy from "./services/proxy.service";
import { logSecurity } from "./services/security-log.service";

/** `oldName`: the route that changes, or null for a new one. The answer has the warnings of the proxy. */
export async function saveRoute(oldName: string | null, formData: FormData): Promise<ActionResult> {
  return withActionPermission(["platform:site"], (actor) =>
    showRules(async () => {
      const parsed = parseForm(routeSchema, formData);
      if (!parsed.success) return parsed;
      const { route, warnings } = await proxy.saveRoute(parsed.data, oldName === null ? undefined : String(oldName));
      const renamed = oldName !== null && oldName !== route.name ? `, was /${oldName}` : "";
      await logSecurity(oldName === null ? "route.added" : "route.changed", actor, {
        detail: `/${route.name} to ${route.backend}, ${route.access}${renamed}`,
      });
      revalidatePath("/dashboard");
      return { success: true, data: warnings };
    })
  );
}

export async function setRouteEnabled(name: string, enabled: boolean): Promise<ActionResult> {
  return withActionPermission(["platform:site"], (actor) =>
    showRules(async () => {
      await proxy.setRouteEnabled(String(name), enabled === true);
      await logSecurity(enabled === true ? "route.on" : "route.off", actor, { detail: `/${name}` });
      revalidatePath("/dashboard");
    })
  );
}

export async function removeRoute(name: string): Promise<ActionResult> {
  return withActionPermission(["platform:site"], (actor) =>
    showRules(async () => {
      await proxy.removeRoute(String(name));
      await logSecurity("route.removed", actor, { detail: `/${name}` });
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
      return (await proxy.testBackend(parsed.data)) ? { success: true } : { error: "Nothing answers there now. You can still save it." };
    })
  );
}

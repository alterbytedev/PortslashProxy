"use server";

import { revalidatePath } from "next/cache";
import { parseForm, type ActionResult } from "@/lib/forms";
import { serviceSchema } from "@/lib/validation/service";
import type { StreamService } from "@/lib/types";
import { showRules, withActionPermission } from "./action-helpers";
import * as proxy from "./services/proxy.service";
import { logSecurity } from "./services/security-log.service";

const describe = ({ name, protocol, port }: StreamService) => `${name}, ${protocol === "both" ? "TCP and UDP" : protocol.toUpperCase()} port ${port}`;

/** `oldName`: the service that changes, or null for a new one. The answer has the warnings of the proxy. */
export async function saveService(oldName: string | null, formData: FormData): Promise<ActionResult> {
  return withActionPermission(["platform:site"], (actor) =>
    showRules(async () => {
      const parsed = parseForm(serviceSchema, formData);
      if (!parsed.success) return parsed;
      const { service, warnings } = await proxy.saveService(parsed.data, oldName === null ? undefined : String(oldName));
      await logSecurity(oldName === null ? "service.added" : "service.changed", actor, {
        detail: `${describe(service)} to ${service.servers.join(" and ")}, for ${service.allow.join(", ") || "anyone"}`,
      });
      revalidatePath("/dashboard");
      return { success: true, data: warnings };
    })
  );
}

export async function setServiceEnabled(name: string, enabled: boolean): Promise<ActionResult> {
  return withActionPermission(["platform:site"], (actor) =>
    showRules(async () => {
      const { service, warnings } = await proxy.setServiceEnabled(String(name), enabled === true);
      await logSecurity(enabled === true ? "service.on" : "service.off", actor, { detail: describe(service) });
      revalidatePath("/dashboard");
      return { success: true, data: warnings };
    })
  );
}

export async function removeService(name: string): Promise<ActionResult> {
  return withActionPermission(["platform:site"], (actor) =>
    showRules(async () => {
      const { service } = await proxy.removeService(String(name));
      await logSecurity("service.removed", actor, { detail: describe(service) });
      revalidatePath("/dashboard");
    })
  );
}

"use server";

import { revalidatePath } from "next/cache";
import { siteConfig } from "@/config/site";
import { parseForm, type ActionResult } from "@/lib/forms";
import { addressSchema, appsSchema, backupSchema, defaultsSchema, emailConfigSchema } from "@/lib/validation/server";
import { showRules, withActionPermission } from "./action-helpers";
import { sendEmail } from "./email";
import * as addresses from "./services/address.service";
import * as emails from "./services/email-config.service";
import * as proxy from "./services/proxy.service";
import { logSecurity } from "./services/security-log.service";

const PAGE = "/dashboard/platform/server";

export async function saveAddress(formData: FormData): Promise<ActionResult<addresses.NewAddress>> {
  return withActionPermission(["platform:site"], (actor) =>
    showRules(async () => {
      const parsed = parseForm(addressSchema, formData);
      if (!parsed.success) return parsed;
      const data = await addresses.changeAddress(parsed.data);
      if (data.link) await logSecurity("address.changed", actor, { detail: data.url });
      return { success: true, data };
    })
  );
}

export async function testAddress(address: string): Promise<ActionResult> {
  return withActionPermission(["platform:site"], () => showRules(() => addresses.testAddress(String(address))));
}

const NOT_YET = "Saved. Names below this domain do not lead to this server yet: follow the steps, then test it.";

/** The domain for apps with an address of their own. The answer has a warning when it does not lead here yet. */
export async function saveApps(formData: FormData): Promise<ActionResult<string | null>> {
  return withActionPermission(["platform:site"], (actor) =>
    showRules(async () => {
      const parsed = parseForm(appsSchema, formData);
      if (!parsed.success) return parsed;
      await proxy.saveApps(parsed.data);
      await logSecurity("site.changed", actor, { detail: `Domain for apps: ${parsed.data.domain}` });
      revalidatePath("/dashboard", "layout");
      return { success: true, data: (await proxy.testApps()) ? null : NOT_YET };
    })
  );
}

export async function removeApps(): Promise<ActionResult> {
  return withActionPermission(["platform:site"], (actor) =>
    showRules(async () => {
      await proxy.saveApps();
      await logSecurity("site.changed", actor, { detail: "Domain for apps: removed" });
      revalidatePath("/dashboard", "layout");
    })
  );
}

export async function testApps(): Promise<ActionResult> {
  return withActionPermission(["platform:site"], () =>
    showRules(async () => ((await proxy.testApps()) ? { success: true } : { error: "Names below this domain do not lead to this server. A new DNS record can take a few minutes." }))
  );
}

export async function saveDefaults(formData: FormData): Promise<ActionResult> {
  return withActionPermission(["platform:site"], (actor) =>
    showRules(async () => {
      const parsed = parseForm(defaultsSchema, formData);
      if (!parsed.success) return parsed;
      await proxy.saveDefaults(parsed.data);
      await logSecurity("site.changed", actor, { detail: "Settings for all routes" });
      revalidatePath("/dashboard", "layout");
    })
  );
}

export async function saveEmailConfig(formData: FormData): Promise<ActionResult> {
  return withActionPermission(["platform:site"], (actor) =>
    showRules(async () => {
      const parsed = parseForm(emailConfigSchema, formData);
      if (!parsed.success) return parsed;
      await emails.saveEmailConfig(parsed.data);
      await logSecurity("email.changed", actor, { detail: parsed.data.host });
      revalidatePath(PAGE);
    })
  );
}

export async function deleteEmailConfig(): Promise<ActionResult> {
  return withActionPermission(["platform:site"], async (actor) => {
    await emails.deleteEmailConfig();
    await logSecurity("email.changed", actor, { detail: "Removed" });
    revalidatePath(PAGE);
    return { success: true };
  });
}

/** To the admin who asks, so nobody can send email to others with it. */
export async function sendTestEmail(): Promise<ActionResult> {
  return withActionPermission(["platform:site"], async (actor) => {
    const sent = await sendEmail({ to: actor.email, subject: `Test from ${siteConfig.name}`, text: "Email works on this server." });
    return sent ? { success: true } : { error: "The email could not be sent. The reason is under Errors." };
  });
}

export async function exportRoutes(): Promise<ActionResult<string>> {
  return withActionPermission(["platform:site"], (actor) =>
    showRules(async () => {
      const file = await proxy.exportRoutes();
      await logSecurity("backup.made", actor);
      return { success: true, data: JSON.stringify(file, null, 2) };
    })
  );
}

export async function importRoutes(formData: FormData): Promise<ActionResult> {
  return withActionPermission(["platform:site"], (actor) =>
    showRules(async () => {
      const parsed = parseForm(backupSchema, formData);
      if (!parsed.success) return parsed;
      let file: unknown;
      try {
        file = JSON.parse(await parsed.data.file.text());
      } catch {
        return { error: "This is not a backup of portslash.", fieldErrors: { file: "This is not a backup of portslash." } };
      }
      const { warnings } = await proxy.importRoutes(file);
      await logSecurity("backup.loaded", actor);
      revalidatePath("/dashboard", "layout");
      return { success: true, data: warnings };
    })
  );
}

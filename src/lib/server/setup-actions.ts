"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { parseForm, type ActionResult } from "@/lib/forms";
import { addressSchema, securitySchema } from "@/lib/validation/server";
import { firstAdminSchema } from "@/lib/validation/user";
import { showRules } from "./action-helpers";
import { countAdmins, saveAdmin } from "./admin-account";
import { getAuthUser } from "./auth";
import { auth } from "./better-auth";
import { RuleError } from "./rules";
import * as addresses from "./services/address.service";
import * as proxy from "./services/proxy.service";
import { logSecurity } from "./services/security-log.service";
import { getSiteConfig, saveSiteConfig } from "./site-config";

/** Nobody is signed in while the server is set up. The key that setup.sh printed is what lets someone in. */
async function withSetupKey(key: string, step: () => Promise<ActionResult>): Promise<ActionResult> {
  return showRules(async () => {
    if (!(await proxy.isSetupOpen(String(key)))) throw new RuleError("The setup was finished, or this link is an old one.");
    return step();
  });
}

/** Never when there is an admin: with the key alone, nobody takes over an account. */
export async function createFirstAdmin(key: string, formData: FormData): Promise<ActionResult> {
  return withSetupKey(key, async () => {
    const parsed = parseForm(firstAdminSchema, formData);
    if (!parsed.success) return parsed;
    if ((await countAdmins()) > 0) throw new RuleError("There is an admin already. Reload this page.");
    const { email, newPassword: password } = parsed.data;
    await saveAdmin(email, password);
    await auth.api.signInEmail({ body: { email, password }, headers: await headers() });
    redirect(`/setup?${new URLSearchParams({ token: key })}`);
  });
}

export async function saveFirstAddress(key: string, formData: FormData): Promise<ActionResult> {
  return withSetupKey(key, async () => {
    const parsed = parseForm(addressSchema, formData);
    if (!parsed.success) return parsed;
    return { success: true, data: await addresses.changeAddress(parsed.data, String(key)) };
  });
}

export async function testFirstAddress(key: string, address: string): Promise<ActionResult> {
  return withSetupKey(key, () => addresses.testAddress(String(address)).then(() => ({ success: true })));
}

/** The last step: closes the wizard for good. */
export async function finishSetup(key: string, formData: FormData): Promise<ActionResult> {
  return withSetupKey(key, async () => {
    const parsed = parseForm(securitySchema, formData);
    if (!parsed.success) return parsed;
    if ((await countAdmins()) === 0) throw new RuleError("Make an admin account first.");
    const [config, user] = await Promise.all([getSiteConfig(), getAuthUser(), proxy.saveDefaults({ access: parsed.data.access })]);
    await saveSiteConfig({ ...config, twoFactorEnabled: parsed.data.twoFactorEnabled });
    await proxy.closeSetup();
    await logSecurity("setup.done", user ?? { email: "setup" });
    redirect("/dashboard?setup=done");
  });
}

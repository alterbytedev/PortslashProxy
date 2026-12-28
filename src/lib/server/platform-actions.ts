"use server";

import type { UserSummary } from "@/lib/types";
import { sendResetLink, sendWelcomeLink, type PasswordLink } from "./account-links";
import { isDuplicate } from "./prisma-errors";
import { notify } from "./services/notification.service";
import { checkRateLimit } from "./rate-limit";
import { logSecurity } from "./services/security-log.service";
import { saveSiteConfig } from "./site-config";
import { showRules, withActionPermission, type ActionResult } from "./action-helpers";
import * as users from "./services/user.service";
import { fieldError, parseForm } from "@/lib/forms";
import { isAdminRole } from "@/lib/rbac";
import { updateSiteConfigSchema } from "@/lib/validation/site-config";
import { addUserSchema } from "@/lib/validation/user";
import { revalidatePath } from "next/cache";

export async function updateSiteConfig(formData: FormData): Promise<ActionResult> {
  return withActionPermission(["platform:site"], async (actor) => {
    const parsed = parseForm(updateSiteConfigSchema, formData);
    if (!parsed.success) return parsed;

    await saveSiteConfig(parsed.data);
    await logSecurity("site.changed", actor);

    revalidatePath("/dashboard/platform", "layout");
    revalidatePath("/login");
    revalidatePath("/signup");
    revalidatePath("/forgot-password");
    revalidatePath("/reset-password");
    revalidatePath("/");
    return { success: true };
  });
}

/** The person gets a link to choose a password: nobody else ever knows it. The answer has the link, for the admin to hand over. */
export async function addUser(formData: FormData): Promise<ActionResult<PasswordLink>> {
  return withActionPermission(["platform:users"], async (actor) => {
    const parsed = parseForm(addUserSchema, formData);
    if (!parsed.success) return parsed;

    let user: UserSummary;
    try {
      user = await users.addUser(parsed.data.email, isAdminRole(parsed.data.role));
    } catch (error) {
      if (isDuplicate(error)) return fieldError("email", "This email already has an account");
      throw error;
    }
    await logSecurity("user.added", actor, { detail: `${user.email}, ${parsed.data.role}` });
    return { success: true, data: await sendWelcomeLink(user) };
  });
}

export async function setSuperAdmin(userId: string, superAdmin: boolean): Promise<ActionResult> {
  return withActionPermission(["platform:users"], async (actor) => {
    if (userId === actor.id) return { error: "You cannot change this for yourself." };

    return showRules(async () => {
      await users.setSuperAdmin(userId, superAdmin === true);
      await logSecurity(superAdmin ? "super-admin.given" : "super-admin.removed", actor, { detail: (await users.findUser(userId))?.email });
      revalidatePath("/dashboard/platform", "layout");
      await notify([userId], superAdmin
        ? { title: "You are now an admin", text: "You can change routes and settings.", href: "/dashboard" }
        : { title: "You are now a visitor", text: "You can open apps, and no longer change anything.", href: "/dashboard" });
    });
  });
}

export async function deleteUser(userId: string): Promise<ActionResult> {
  return withActionPermission(["platform:users"], async (actor) => {
    if (userId === actor.id) return { error: "You cannot remove yourself." };

    return showRules(async () => {
      const removed = await users.findUser(userId);
      await users.deleteUser(userId);
      await logSecurity("user.removed", actor, { detail: removed?.email });
      revalidatePath("/dashboard/platform", "layout");
    });
  });
}

/**
 * A link with which the person chooses a new password. An admin never sets one:
 * whoever knows it could sign in as that person.
 */
export async function makePasswordReset(userId: string): Promise<ActionResult<PasswordLink>> {
  return withActionPermission(["platform:users"], async (actor) => {
    if (!(await checkRateLimit("admin-reset", actor.id)).allowed) {
      return { error: "Too many reset links. Try again in an hour." };
    }
    const user = await users.findUser(userId);
    if (!user) return { error: "Account not found" };
    const made = await sendResetLink(user);
    await logSecurity("user.reset-link", actor, { detail: user.email });
    return { success: true, data: made };
  });
}

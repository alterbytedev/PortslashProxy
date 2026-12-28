import "server-only";

import { fieldError, type ActionResult } from "@/lib/forms";
import type { Permission } from "@/lib/rbac";
import { requireAnyPermission, requireVerifiedAllPermissions, type AuthUser } from "./auth";
import { hasProof } from "./password-proof";
import { RuleError } from "./rules";

export type { ActionResult };

const ASK_PASSWORD = { error: "Enter your password first.", needsPassword: true };

/**
 * Wraps a Server Action body to enforce permission checks before execution.
 * Needs a verified email and every listed permission (use mode "any" for at-least-one).
 * A change to the platform also needs the password, given in this tab: `runAction` in src/lib/password-proof.ts asks.
 * Redirects to /forbidden on failure — same behaviour as page-level guards.
 */
export async function withActionPermission<T>(
  permissions: Permission[],
  fn: (user: AuthUser) => Promise<T>,
  options: { mode: "any" | "all" } = { mode: "all" }
): Promise<T | typeof ASK_PASSWORD> {
  const user =
    options.mode === "any"
      ? await requireAnyPermission(...permissions)
      : await requireVerifiedAllPermissions(...permissions);
  if (permissions.some((permission) => permission.startsWith("platform:")) && !(await hasProof(user.sessionId))) return ASK_PASSWORD;
  return fn(user);
}

/** Runs a change in an action. When a rule forbids it, its message is the answer; other errors go on to the log. */
export async function showRules<T = unknown>(change: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return (await change()) ?? { success: true };
  } catch (error) {
    if (error instanceof RuleError) return error.field ? fieldError(error.field, error.message) : { error: error.message };
    throw error;
  }
}

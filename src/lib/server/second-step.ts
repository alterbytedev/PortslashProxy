import "server-only";

import { env } from "@/config/env";

/**
 * A super admin opens every tenant, so on a real site a password alone is not enough for one. Until the second step
 * is on, they are someone without the powers of a super admin. See docs/ai/backend.md#second-step-passkeys-and-looking-as-someone-else
 */
export function needsSecondStep(user: { superAdmin?: boolean | null; twoFactorEnabled?: boolean | null }): boolean {
  return env.isDeployed && user.superAdmin === true && user.twoFactorEnabled !== true;
}

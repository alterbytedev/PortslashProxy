import "server-only";

import { prisma } from "@/lib/server/prisma";
import { reportError } from "@/lib/server/report-error";
import { daysFromNow } from "@/lib/utils";

export const SECURITY_RETENTION_DAYS = 90;
export const SECURITY_PAGE_SIZE = 25;
const MAX_TEXT = 200;

/** What is written down, and how the page says it. */
export const SECURITY_ACTIONS = {
  "sign-in": "Signed in",
  "sign-in.failed": "Sign-in failed",
  "account.created": "Made an account",
  "email.verified": "Verified the email address",
  "password.changed": "Changed the password",
  "password.change-failed": "Failed to change the password",
  "password.reset-asked": "Asked for a reset link",
  "password.reset": "Reset the password",
  "second-step.on": "Turned on two-factor sign-in",
  "second-step.off": "Turned off two-factor sign-in",
  "passkey.added": "Added a passkey",
  "passkey.removed": "Removed a passkey",
  "impersonation.started": "Started to look as someone else",
  "impersonation.stopped": "Stopped looking as someone else",
  "user.added": "Added an account",
  "user.removed": "Removed an account",
  "user.reset-link": "Made a reset link",
  "super-admin.given": "Made someone admin",
  "super-admin.removed": "Made an admin a visitor",
  "address.changed": "Changed the address",
  "email.changed": "Changed the mail server",
  "backup.made": "Downloaded a backup",
  "backup.loaded": "Loaded a backup",
  "setup.done": "Finished the setup",
  "route.added": "Added a route",
  "route.changed": "Changed a route",
  "route.on": "Turned on a route",
  "route.off": "Turned off a route",
  "route.removed": "Removed a route",
  "service.added": "Added a TCP or UDP service",
  "service.changed": "Changed a TCP or UDP service",
  "service.on": "Turned on a TCP or UDP service",
  "service.off": "Turned off a TCP or UDP service",
  "service.removed": "Removed a TCP or UDP service",
  "site.changed": "Changed the settings",
} as const;

export type SecurityAction = keyof typeof SECURITY_ACTIONS;

/**
 * Writes down an event about access. Call it after it happened. Never passwords, codes or links.
 * A failure to write is reported and never stops the sign-in or change itself.
 */
export async function logSecurity(
  action: SecurityAction,
  who: { email: string; id?: string },
  { detail, ip }: { detail?: string; ip?: string } = {}
): Promise<void> {
  try {
    await prisma.securityEvent.create({
      data: { action, email: who.email.slice(0, MAX_TEXT), actorId: who.id, detail: detail?.slice(0, MAX_TEXT), ip },
    });
    await prisma.securityEvent.deleteMany({ where: { createdAt: { lt: daysFromNow(-SECURITY_RETENTION_DAYS) } } });
  } catch (error) {
    await reportError(error, "security-log");
  }
}

/** The last few, for the page Routes. */
export function listRecentSecurityEvents() {
  return prisma.securityEvent.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 5 });
}

/** Newest first. `before` is the id of the last entry of the page before; one that is gone gives the first page. */
export async function listSecurityEvents(before?: string) {
  const rows = await prisma.securityEvent.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    // One more than a page tells whether there is another, without counting.
    take: SECURITY_PAGE_SIZE + 1,
    ...(before && { cursor: { id: before }, skip: 1 }),
  });
  if (before && rows.length === 0) return listSecurityEvents();
  const items = rows.slice(0, SECURITY_PAGE_SIZE);
  return { items, olderCursor: rows.length > SECURITY_PAGE_SIZE ? items[items.length - 1].id : undefined };
}

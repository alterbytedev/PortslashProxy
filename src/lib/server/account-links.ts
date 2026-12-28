import "server-only";

import { randomBytes } from "node:crypto";
import { RESET_PASSWORD_PATH } from "@/config/auth-paths";
import { env } from "@/config/env";
import { daysFromNow } from "@/lib/utils";
import { auth } from "./better-auth";
import { isEmailReady, sendPasswordResetEmail, sendWelcomeEmail } from "./email";

/** Where a verification link ends. `DashboardToasts` thanks the person there. */
export const AFTER_VERIFY_URL = `${env.APP_URL}/dashboard?verified=true`;

const ONE_HOUR = 1 / 24;
const WELCOME_DAYS = 7;

/**
 * The link with which someone chooses a password, made by an admin. The endpoint of
 * Better Auth is for the person: it counts attempts per visitor, and stops when
 * "Forgot password" is turned off. The link is the same, so `/api/auth` handles it.
 */
async function createPasswordLink(userId: string, days: number): Promise<string> {
  const { internalAdapter, baseURL } = await auth.$context;
  const token = randomBytes(24).toString("base64url");
  await internalAdapter.createVerificationValue({
    value: userId,
    identifier: `reset-password:${token}`,
    expiresAt: daysFromNow(days),
  });
  const callback = encodeURIComponent(`${env.APP_URL}${RESET_PASSWORD_PATH}`);
  return `${baseURL}/reset-password/${token}?callbackURL=${callback}`;
}

/** The admin can always hand over the link: a server at home often sends no email. `sent`: whether it was emailed too. */
export interface PasswordLink {
  link: string;
  sent: boolean;
}

async function hand(user: { id: string; email: string }, days: number, send: (email: string, link: string) => Promise<boolean>): Promise<PasswordLink> {
  const [link, isReady] = await Promise.all([createPasswordLink(user.id, days), isEmailReady()]);
  return { link, sent: isReady && (await send(user.email, link)) };
}

export const sendResetLink = (user: { id: string; email: string }) => hand(user, ONE_HOUR, sendPasswordResetEmail);

/** For an account that an admin made: the person chooses the password. */
export const sendWelcomeLink = (user: { id: string; email: string }) => hand(user, WELCOME_DAYS, sendWelcomeEmail);

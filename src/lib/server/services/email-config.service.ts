import "server-only";

import { prisma } from "@/lib/server/prisma";
import { EMAIL_ID } from "@/lib/server/email";
import { RuleError } from "@/lib/server/rules";
import type { emailConfigSchema } from "@/lib/validation/server";
import type { z } from "zod";

/** For the form: everything but the password. */
export function findEmailConfig() {
  return prisma.emailConfig.findUnique({ where: { id: EMAIL_ID }, select: { host: true, port: true, user: true, from: true } });
}

export async function saveEmailConfig({ pass, ...rest }: z.output<typeof emailConfigSchema>): Promise<void> {
  if (!pass) {
    // The password belongs to that server: with another one, it would go to a stranger.
    const { count } = await prisma.emailConfig.updateMany({ where: { id: EMAIL_ID, host: rest.host }, data: rest });
    if (count === 0) throw new RuleError("Enter the password", "pass");
    return;
  }
  await prisma.emailConfig.upsert({ where: { id: EMAIL_ID }, create: { id: EMAIL_ID, ...rest, pass }, update: { ...rest, pass } });
}

export async function deleteEmailConfig(): Promise<void> {
  await prisma.emailConfig.deleteMany({ where: { id: EMAIL_ID } });
}

import { randomUUID } from "node:crypto";
import { prisma } from "./prisma";
import { hashPassword } from "./password";

// Also used by prisma/seed.ts and scripts/reset-admin.ts, which run outside Next.js: no "server-only" here.

export const countAdmins = () => prisma.user.count({ where: { superAdmin: true } });

/**
 * Makes an admin who can sign in with this password. Someone may have this address already: then the account becomes
 * an admin, and every other way into it ends. True when the account is new.
 */
export async function saveAdmin(address: string, password: string): Promise<boolean> {
  const email = address.toLowerCase().trim();
  const secret = await hashPassword(password);
  return prisma.$transaction(async (tx) => {
    const existing = await tx.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
    const id = existing?.id ?? randomUUID();
    const rights = { superAdmin: true, emailVerified: true, twoFactorEnabled: false };
    if (existing) {
      await Promise.all([
        tx.session.deleteMany({ where: { userId: id } }),
        tx.twoFactor.deleteMany({ where: { userId: id } }),
        tx.passkey.deleteMany({ where: { userId: id } }),
        tx.account.deleteMany({ where: { userId: id } }),
      ]);
      await tx.user.update({ where: { id }, data: rights });
    } else {
      await tx.user.create({ data: { id, email, name: email.split("@")[0] || "Admin", ...rights } });
    }
    await tx.account.create({
      data: { id: randomUUID(), accountId: id, providerId: "credential", issuer: "local:credential", userId: id, password: secret },
    });
    return !existing;
  });
}

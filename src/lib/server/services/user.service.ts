import "server-only";

import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma";
import type { ListQuery } from "@/lib/server/api-helpers";
import { prisma } from "@/lib/server/prisma";
import { changeWithRules, RuleError, type Tx } from "@/lib/server/rules";
import { MAX_NAME } from "@/lib/validation/user";
import type { UserSummary } from "@/lib/types";

const userSummarySelect = {
  id: true,
  name: true,
  email: true,
  superAdmin: true,
  emailVerified: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

export const USER_SORT_FIELDS = ["createdAt", "name", "email"] as const;

export interface UserQuery extends ListQuery<(typeof USER_SORT_FIELDS)[number]> {
  superAdmin?: boolean;
  verified?: boolean;
}

export async function listUserPage({ skip, take, sort, order, search, superAdmin, verified }: UserQuery) {
  const contains = { contains: search, mode: "insensitive" as const };
  const where: Prisma.UserWhereInput = {
    ...(search && { OR: [{ name: contains }, { email: contains }] }),
    superAdmin,
    emailVerified: verified,
  };
  const [items, total] = await Promise.all([
    // The id keeps people with the same value in their place from page to page.
    prisma.user.findMany({ where, orderBy: [{ [sort]: order }, { id: "asc" }], skip, take, select: userSummarySelect }),
    prisma.user.count({ where }),
  ]);
  return { items, total };
}

/** Without a password: nobody can sign in until the person chose one with the link. */
export function addUser(email: string, superAdmin: boolean): Promise<UserSummary> {
  const name = email.split("@")[0].slice(0, MAX_NAME) || "User";
  return prisma.user.create({ data: { id: randomUUID(), name, email, emailVerified: false, superAdmin }, select: userSummarySelect });
}

/** Who to tell about the server itself. */
export async function listAdminIds(): Promise<string[]> {
  // All: a server has a few admins.
  const admins = await prisma.user.findMany({ where: { superAdmin: true }, select: { id: true } });
  return admins.map(({ id }) => id);
}

/** Who can be given access to an app. */
export async function listAccountEmails(): Promise<string[]> {
  // All: one short text for each account, and the picker shows a few at a time.
  const accounts = await prisma.user.findMany({ orderBy: { email: "asc" }, select: { email: true } });
  return accounts.map(({ email }) => email);
}

export function findUser(id: string) {
  return prisma.user.findUnique({ where: { id }, select: { id: true, email: true } });
}

/**
 * Runs a change and undoes it when it would leave no admin. Someone who
 * did not verify their email cannot get in, so they do not count.
 */
function keepSuperAdmin(change: (tx: Tx) => Promise<void>): Promise<void> {
  return changeWithRules(async (tx) => {
    const count = () => tx.user.count({ where: { superAdmin: true, emailVerified: true } });
    const before = await count();
    await change(tx);
    if (before > 0 && (await count()) === 0) {
      throw new RuleError("There must be an admin. Make someone else admin first.");
    }
  });
}

export function setSuperAdmin(userId: string, superAdmin: boolean): Promise<void> {
  return keepSuperAdmin(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { superAdmin } });
  });
}

export function deleteUser(userId: string): Promise<void> {
  return keepSuperAdmin(async (tx) => {
    await tx.user.delete({ where: { id: userId } });
  });
}

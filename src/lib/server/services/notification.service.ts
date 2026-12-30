import "server-only";

import { sendInBackground } from "@/lib/server/email";
import { prisma } from "@/lib/server/prisma";
import { reportError } from "@/lib/server/report-error";
import { sendPush } from "@/lib/server/services/push.service";
import type { NotificationRow } from "@/lib/types";
import { daysFromNow } from "@/lib/utils";

const KEEP_DAYS = 90;
const MAX_SHOWN = 30;

export interface NewNotification {
  /** What happened, in a few words: "You are now an admin". */
  title: string;
  /** Shows instead of the title on a locked screen. Set it when the title holds an email address. */
  pushTitle?: string;
  text?: string;
  /** Page in the dashboard it is about. */
  href?: string;
}

/** The same after a change on the settings page and after a link from an email. */
export const PASSWORD_CHANGED: NewNotification = {
  title: "Your password was changed",
  text: "Your other devices are signed out. Was it not you? Reset your password now, and tell an administrator.",
  href: "/dashboard/settings",
};

/**
 * Tells people something they have to know or do, in the bell and on their
 * saved devices. Call it after the change worked, and leave out who did it. A failure is reported and never stops the
 * change itself.
 */
export async function notify(userIds: string[], notification: NewNotification): Promise<void> {
  const people = [...new Set(userIds)];
  if (people.length === 0) return;
  const { pushTitle, ...row } = notification;
  try {
    await prisma.notification.createMany({ data: people.map((userId) => ({ ...row, userId })) });
    sendInBackground(sendPush(people, { title: pushTitle ?? row.title, href: row.href ?? "/dashboard" }));
    await prisma.notification.deleteMany({ where: { userId: { in: people }, createdAt: { lt: daysFromNow(-KEEP_DAYS) } } });
  } catch (error) {
    await reportError(error, "notification");
  }
}

/** Which of these was told last to any of these people. Undefined: none of them, or too long ago. */
export async function findLatestTitle(userIds: string[], titles: string[]): Promise<string | undefined> {
  const row = await prisma.notification.findFirst({
    where: { userId: { in: userIds }, title: { in: titles } },
    orderBy: { createdAt: "desc" },
    select: { title: true },
  });
  return row?.title;
}

/** Newest first. The person comes from the session, never from the request. */
export async function listNotifications(userId: string): Promise<NotificationRow[]> {
  const rows = await prisma.notification.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: MAX_SHOWN,
    select: { id: true, title: true, text: true, href: true, readAt: true, createdAt: true },
  });
  return rows.map(({ readAt, ...row }) => ({ ...row, isRead: readAt !== null }));
}

export async function markRead(userId: string, ids: string[]): Promise<void> {
  await prisma.notification.updateMany({ where: { userId, id: { in: ids }, readAt: null }, data: { readAt: new Date() } });
}

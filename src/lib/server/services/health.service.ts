import "server-only";

import { prisma } from "@/lib/server/prisma";

/** A pooler lets a question wait for minutes while the database is gone. */
const PATIENCE_MS = 3000;

/** Whether this server reaches the database now. */
export async function isDatabaseReachable(): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const tooLate = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`The database did not answer within ${PATIENCE_MS} ms`)), PATIENCE_MS);
    });
    await Promise.race([prisma.$queryRaw`SELECT 1`, tooLate]);
    return true;
  } catch (error) {
    // Not in the error log: that is in the database that does not answer.
    console.error("[health]", error);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

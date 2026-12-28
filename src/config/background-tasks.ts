import "server-only";

import type { TaskKind } from "@/lib/server/task-kind";

/**
 * All work that can go on in the background, by name. The name is saved with each
 * task, so do not change it while tasks with it are unfinished.
 */
export const taskKinds: Readonly<Record<string, TaskKind>> = {
};

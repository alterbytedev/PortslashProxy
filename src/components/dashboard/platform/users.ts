import type { FromApi, UserSummary } from "@/lib/types";

/** Address of the account list below `/api`, for the table and for whatever changes an account. */
export const USERS = "platform/users";

export type UserRow = FromApi<UserSummary>;

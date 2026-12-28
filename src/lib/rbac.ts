import { dashboardNav, type Permission } from "@/config/nav";

export type { Permission };

/** Who may do what, read from the pages in `src/config/nav.ts`. Safe in client code. */
const keys = (isIncluded: (platform: boolean) => boolean): readonly Permission[] => [
  ...new Set(
    dashboardNav.flatMap(({ items }) =>
      items.filter(({ platform = false }) => isIncluded(platform)).map(({ permission }) => permission as Permission)
    )
  ),
];

export const PERMISSIONS = keys(() => true);
const VISITOR_PERMISSIONS = keys((platform) => !platform);

/** The two kinds of accounts. An admin manages everything, a visitor opens apps that ask to sign in. */
export const getRoleName = ({ superAdmin }: { superAdmin: boolean }) => (superAdmin ? "Admin" : "Visitor");

/** The kind that was chosen in a form or a filter. */
export const isAdminRole = (role: string) => role === "admin";

/** Everything someone may do. Every guard asks it. */
export const getPermissions = ({ superAdmin }: { superAdmin: boolean }): readonly Permission[] =>
  superAdmin ? PERMISSIONS : VISITOR_PERMISSIONS;

/** Whether these permissions are enough: all of the needed ones, or at least one. */
export function isAllowed(own: readonly string[], needed: readonly Permission[], mode: "all" | "any" = "all"): boolean {
  const has = (permission: Permission) => own.includes(permission);
  return mode === "all" ? needed.every(has) : needed.some(has);
}

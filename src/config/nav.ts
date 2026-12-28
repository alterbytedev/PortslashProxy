import type { LucideIcon } from "lucide-react";
import { Bug, History, Route, Server, Settings, UserRound, Users } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Opens the page, as `resource:action`. Every page under /dashboard needs one. */
  permission?: string;
  /** Only for admins. Without it, everyone with an account can open the page. */
  platform?: boolean;
}

export interface NavSection {
  /** Heading above the items; also the first step of the breadcrumb. */
  label?: string;
  /** Sections next to each other with the same group are one menu entry that opens on click. */
  group?: { label: string; icon: LucideIcon };
  items: readonly NavItem[];
}

/**
 * Every dashboard page, in menu order. Add a page here and the menu, the
 * breadcrumb and its permission follow.
 */
const sections = [
  {
    items: [
      { href: "/dashboard", label: "Routes", icon: Route, permission: "app:dashboard" },
      { href: "/dashboard/platform/activity", label: "Activity", icon: History, permission: "platform:activity", platform: true },
    ],
  },
  {
    group: { label: "Settings", icon: Settings },
    items: [
      { href: "/dashboard/platform/server", label: "Server", icon: Server, permission: "platform:site", platform: true },
      { href: "/dashboard/platform/users", label: "Accounts", icon: Users, permission: "platform:users", platform: true },
      { href: "/dashboard/platform/errors", label: "Errors", icon: Bug, permission: "platform:errors", platform: true },
      { href: "/dashboard/settings", label: "My account", icon: UserRound, permission: "app:account" },
    ],
  },
] as const satisfies readonly NavSection[];

export const dashboardNav: readonly NavSection[] = sections;

type Item = (typeof sections)[number]["items"][number];

/** Everything an account can allow. */
export type Permission = Item["permission"];

/** Address of a page in the menu. */
export type DashboardPath = Item["href"];

/** Keeps the items the user may open. A section left without items is dropped. */
export function getVisibleNav(
  sections: readonly NavSection[],
  permissions: readonly string[]
): NavSection[] {
  return sections
    .map((section) => ({
      ...section,
      items: section.items.filter(
        ({ permission }) => !permission || permissions.includes(permission)
      ),
    }))
    .filter((section) => section.items.length > 0);
}

/**
 * The current page: the item with the longest matching href, so "Routes"
 * is not the current page on "/dashboard/platform/users".
 */
export function getCurrentNav(
  sections: readonly NavSection[],
  pathname: string
): { section?: string; item: NavItem } | undefined {
  return sections
    .flatMap(({ label, group, items }) => items.map((item) => ({ section: label ?? group?.label, item })))
    .filter(
      ({ item }) => pathname === item.href || pathname.startsWith(`${item.href}/`)
    )
    .sort((a, b) => b.item.href.length - a.item.href.length)[0];
}

"use client";

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Avatar,
  AvatarFallback,
  Link,
  LoadingBar,
} from "@/components/ui";
import { LogOut, UserRound } from "lucide-react";
import { getRoleName, type Permission } from "@/lib/rbac";
import { siteConfig } from "@/config/site";
import { useSignOut } from "@/hooks/use-sign-out";
import { Breadcrumb } from "./Breadcrumb";
import { MobileMenu } from "./MobileMenu";
import { Notifications, type NotificationsProps } from "./Notifications";
import { QuickSearch } from "./QuickSearch";
import { SidebarNav } from "./SidebarNav";

interface NavbarProps {
  user: { id: string; email: string; superAdmin: boolean };
  userPermissions: readonly Permission[];
  notifications: NotificationsProps["initial"];
}

export function Navbar({ user, userPermissions, notifications }: NavbarProps) {
  const { signOut, isPending } = useSignOut();

  const initials = user.email
    .split("@")[0]
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
      <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center justify-between border-b border-border bg-background px-2 md:px-5 print:hidden">
        {isPending && <LoadingBar />}
        <div className="flex min-w-0 items-center gap-1">
          <MobileMenu title={siteConfig.name}>
            <SidebarNav userPermissions={userPermissions} />
          </MobileMenu>
          <Breadcrumb />
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <QuickSearch userPermissions={userPermissions} />
          <Notifications userId={user.id} initial={notifications} />
          <DropdownMenu>
            <DropdownMenuTrigger
              id="user-menu-trigger"
              render={(props) => (
                <Button
                  variant="ghost"
                  size="icon"
                  className="rounded-full"
                  aria-label={`${initials}, user menu`}
                  data-testid="user-menu-trigger"
                  {...props}
                >
                  <Avatar className="size-7">
                    <AvatarFallback className="bg-accent text-xs font-medium text-foreground">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                </Button>
              )}
            />
            <DropdownMenuContent align="end" className="w-56">
              <div className="px-2 py-2">
                <p className="text-sm font-medium wrap-anywhere">{user.email}</p>
                <p className="text-xs text-muted-foreground">{getRoleName(user)}</p>
              </div>
              <DropdownMenuItem render={<Link href="/dashboard/settings" />}>
                <UserRound className="mr-2 size-4" />
                My account
              </DropdownMenuItem>
              <DropdownMenuItem onClick={signOut} disabled={isPending}>
                <LogOut className="mr-2 size-4" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
    </>
  );
}

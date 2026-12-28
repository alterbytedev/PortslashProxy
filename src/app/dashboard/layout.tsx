import type { ReactNode } from "react";
import { isImpersonated, requireVerifiedAuth } from "@/lib/server/auth";
import { getPermissions } from "@/lib/rbac";
import { Callout } from "@/components/ui";
import { Link } from "@/components/ui/link";
import { Sidebar, Navbar } from "@/components/layout";
import { QueryProvider } from "@/components/providers/query-provider";
import { listNotifications } from "@/lib/server/services/notification.service";
import { KeepPushDevice } from "@/components/dashboard/PushSettings";
import { isPushOn } from "@/lib/server/services/push.service";
import { DashboardToasts } from "@/components/dashboard/DashboardToasts";
import { Suspense } from "react";
import { PasswordPrompt } from "@/components/dashboard/PasswordPrompt";
import { env } from "@/config/env";
import { ImpersonationBanner } from "@/components/dashboard/ImpersonationBanner";

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await requireVerifiedAuth();
  const userPermissions = getPermissions(user);
  // At the same time: every page of the dashboard waits for this.
  const [notifications, impersonated] = await Promise.all([listNotifications(user.id), isImpersonated()]);

  return (
    <QueryProvider>
      <div className="flex min-h-screen">
        <Suspense>
          <DashboardToasts />
        </Suspense>
        {isPushOn() && !impersonated && <KeepPushDevice />}
        <Sidebar userPermissions={userPermissions} />
        <div className="flex min-w-0 flex-1 flex-col">
          <Navbar
            user={user}
            userPermissions={userPermissions}
            // Dates as text, the same as from the API.
            notifications={notifications.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }))}
          />
          <main className="w-full max-w-400 flex-1 p-4 md:px-5 print:p-0">
            {impersonated && <ImpersonationBanner email={user.email} />}
            {env.isDeployed && user.superAdmin && !user.twoFactorEnabled && (
              <Callout className="mb-4">
                This account can change everything here. Protect it with two-factor sign-in, under{" "}
                <Link href="/dashboard/settings" className="underline underline-offset-4">My account</Link>.
              </Callout>
            )}
            {children}
          </main>
          <PasswordPrompt />
        </div>
      </div>
    </QueryProvider>
  );
}

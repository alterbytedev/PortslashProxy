import type { Metadata } from "next";
import { AppList } from "@/components/dashboard/routes/AppList";
import { RouteOverview } from "@/components/dashboard/routes/RouteOverview";
import { RouteTable } from "@/components/dashboard/routes/RouteTable";
import { Page } from "@/components/layout/Page";
import { Callout } from "@/components/ui";
import { env } from "@/config/env";
import { getPermissions } from "@/lib/rbac";
import { canOpen } from "@/lib/route-access";
import { getServiceHost } from "@/lib/route-address";
import { requirePageAccess } from "@/lib/server/auth";
import { listRoutes, ProxyDownError } from "@/lib/server/services/proxy.service";
import { listRecentSecurityEvents, SECURITY_ACTIONS, type SecurityAction } from "@/lib/server/services/security-log.service";

export const metadata: Metadata = { title: "Routes" };

export default async function RoutesPage() {
  const user = await requirePageAccess("/dashboard");
  const canManage = getPermissions(user).includes("platform:site");
  const origin = new URL(env.APP_URL).origin;
  const [list, activity] = await Promise.all([
    listRoutes().catch((error: unknown) => {
      if (error instanceof ProxyDownError) return null;
      throw error;
    }),
    getPermissions(user).includes("platform:activity") ? listRecentSecurityEvents() : [],
  ]);

  const recent = activity.map(({ id, action, detail, email, createdAt }) => ({
    id,
    what: `${SECURITY_ACTIONS[action as SecurityAction] ?? action}${detail ? `: ${detail}` : ""}`,
    email,
    createdAt,
  }));

  return (
    <Page
      width={canManage ? "full" : "regular"}
      title={canManage ? "Routes" : "Apps"}
      description={canManage ? "Give each app a web address, and choose who can open it." : "What you can open here."}
    >
      {!list ? (
        <Callout variant="destructive">
          {canManage ? "The proxy service does not answer. On the server, look at: systemctl status portslash-ctl.socket" : "The list is not available now. Try again in a moment."}
        </Callout>
      ) : canManage ? (
        <>
          <RouteTable
            routes={list.routes}
            settings={list.settings}
            apps={list.apps}
            origin={origin}
            services={list.services}
            streams={{ ready: list.streams_ready, host: getServiceHost(list.address, list.server_ip), lowestPort: list.lowest_port, firewall: list.firewall }}
          />
          {list.routes.length > 0 && <RouteOverview settings={list.settings} apps={list.apps} origin={origin} activity={recent} />}
        </>
      ) : (
        <AppList
          routes={list.routes.filter(({ enabled, access, people }) => enabled && (access !== "login" || canOpen({ email: user.email, admin: false }, people)))} apps={list.apps} origin={origin} />
      )}
    </Page>
  );
}

import type { Metadata } from "next";
import { AppList } from "@/components/dashboard/routes/AppList";
import { RouteTable } from "@/components/dashboard/routes/RouteTable";
import { Page } from "@/components/layout/Page";
import { Callout } from "@/components/ui";
import { env } from "@/config/env";
import { getPermissions } from "@/lib/rbac";
import { requirePageAccess } from "@/lib/server/auth";
import { listRoutes, ProxyDownError } from "@/lib/server/services/proxy.service";

export const metadata: Metadata = { title: "Routes" };

export default async function RoutesPage() {
  const user = await requirePageAccess("/dashboard");
  const canManage = getPermissions(user).includes("platform:site");
  const origin = new URL(env.APP_URL).origin;
  const list = await listRoutes().catch((error: unknown) => {
    if (error instanceof ProxyDownError) return null;
    throw error;
  });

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
        <RouteTable routes={list.routes} settings={list.settings} apps={list.apps} origin={origin} />
      ) : (
        <AppList routes={list.routes.filter(({ enabled }) => enabled)} apps={list.apps} origin={origin} />
      )}
    </Page>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { SiteSettings } from "@/components/dashboard/platform/SiteSettings";
import { AddressSettings } from "@/components/dashboard/server/AddressSettings";
import { AppsDomainSettings } from "@/components/dashboard/server/AppsDomainSettings";
import { BackupSettings } from "@/components/dashboard/server/BackupSettings";
import { EmailSettings } from "@/components/dashboard/server/EmailSettings";
import { RouteDefaults } from "@/components/dashboard/server/RouteDefaults";
import { Page } from "@/components/layout/Page";
import { Callout } from "@/components/ui";
import { requirePageAccess } from "@/lib/server/auth";
import { findEmailConfig } from "@/lib/server/services/email-config.service";
import { listRoutes, ProxyDownError } from "@/lib/server/services/proxy.service";
import { getSiteConfig } from "@/lib/server/site-config";
import { version } from "../../../../../package.json";

export const metadata: Metadata = { title: "Server" };

export default async function ServerPage() {
  await requirePageAccess("/dashboard/platform/server");
  const [siteConfig, email, proxy] = await Promise.all([
    getSiteConfig(),
    findEmailConfig(),
    listRoutes().catch((error: unknown) => {
      if (error instanceof ProxyDownError) return null;
      throw error;
    }),
  ]);

  return (
    <Page title="Server" description="Everything from the setup, and more. Changes apply right away.">
      {proxy ? (
        <>
          <Suspense>
            <AddressSettings
              address={proxy.address}
              settings={proxy.settings}
              ip={proxy.address?.kind === "ip" ? new URL(proxy.address.url).hostname : ""}
            />
          </Suspense>
          <AppsDomainSettings apps={proxy.apps} settings={proxy.settings} />
          <RouteDefaults settings={proxy.settings} />
        </>
      ) : (
        <Callout variant="destructive">The proxy service does not answer. On the server, look at: systemctl status portslash-ctl.socket</Callout>
      )}
      <SiteSettings siteConfig={siteConfig} />
      <EmailSettings saved={email} />
      {proxy && <BackupSettings />}
      <p className="text-sm text-muted-foreground">portslash {version}</p>
    </Page>
  );
}

import { ContentSection } from "@/components/layout/ContentSection";
import { ButtonLink, DescriptionList } from "@/components/ui";
import type { AppsDomain, ProxySettings } from "@/lib/types";
import { formatAgo } from "@/lib/utils";

interface RouteOverviewProps {
  settings: ProxySettings;
  apps: AppsDomain | null;
  /** The main address, where the dashboard is. */
  origin: string;
  activity: { id: string; what: string; email: string; createdAt: Date }[];
}

/** Below the routes, for admins: what every route gets by default, and what happened last. */
export function RouteOverview({ settings, apps, origin, activity }: RouteOverviewProps) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <ContentSection
        title="Server settings"
        description="What a route gets when its own form says nothing else."
        action={<ButtonLink variant="outline" size="sm" href="/dashboard/platform/server">Change settings</ButtonLink>}
      >
        <DescriptionList
          items={[
            { label: "Main address", value: origin },
            { label: "Domain for apps", value: apps?.domain ?? "Not set up" },
            { label: "Who can open a new route", value: settings.access === "public" ? "Public" : "Require login" },
            { label: "Largest upload", value: `${settings.max_upload_mb} MB` },
            { label: "Longest wait for an app", value: `${settings.timeout} seconds` },
          ]}
        />
      </ContentSection>
      <ContentSection
        title="Recent activity"
        description="The latest changes and sign-ins."
        action={<ButtonLink variant="outline" size="sm" href="/dashboard/platform/activity">View all</ButtonLink>}
      >
        {activity.length === 0 ? (
          <p className="text-muted-foreground">Nothing yet.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {activity.map((entry) => (
              <li key={entry.id} className="flex min-h-9 items-center justify-between gap-4 py-1.5">
                <span className="min-w-0 wrap-anywhere">
                  {entry.what}
                  <span className="block text-xs text-muted-foreground">{entry.email}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{formatAgo(entry.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </ContentSection>
    </div>
  );
}

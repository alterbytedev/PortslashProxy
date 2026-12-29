import { AppWindow } from "lucide-react";
import { EmptyState } from "@/components/ui";
import { getRouteAddress } from "@/lib/route-address";
import type { AppsDomain, ProxyRoute } from "@/lib/types";

/** For people who only open apps. Says nothing about where they run. */
export function AppList({ routes, apps, origin }: { routes: Pick<ProxyRoute, "name" | "own_address">[]; apps: AppsDomain | null; origin: string }) {
  if (routes.length === 0) {
    return <EmptyState icon={AppWindow} title="No apps yet" description="An admin adds them. They show up here." />;
  }
  return (
    <ul className="divide-y divide-border rounded-lg border border-border">
      {routes.map((route) => (
        <li key={route.name}>
          <a
            href={getRouteAddress(origin, apps, route)}
            target="_blank"
            rel="noopener"
            className="flex min-h-11 items-center px-3 font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          >
            {route.name || "/"}
          </a>
        </li>
      ))}
    </ul>
  );
}

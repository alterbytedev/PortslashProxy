"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { EllipsisVertical, Plus, Waypoints } from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  ConfirmDialog,
  CopyButton,
  DataTable,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  Status,
  type DataTableColumn,
} from "@/components/ui";
import { useServerAction } from "@/hooks";
import { apiFetch } from "@/lib/api";
import { removeRoute, setRouteEnabled } from "@/lib/server/route-actions";
import type { ProxyRoute, ProxySettings } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";
import { RoutePanel } from "./RoutePanel";

const ACCESS_LABELS = { login: "Require login", password: "Password", public: "Public" };

export const getAddress = (origin: string, name: string) => `${origin}/${name && `${name}/`}`;

function RouteStatus({ route, up }: { route: ProxyRoute; up: boolean | undefined }) {
  if (!route.enabled) return <Status tone="neutral">Off</Status>;
  if (up === undefined) return <Status tone="neutral">Checking</Status>;
  return up ? <Status tone="success">Up</Status> : <Status tone="destructive">Not answering</Status>;
}

export function RouteTable({ routes, settings, origin }: { routes: ProxyRoute[]; settings: ProxySettings; origin: string }) {
  const [panel, setPanel] = useState<{ open: boolean; route?: ProxyRoute; count: number }>({ open: false, count: 0 });
  const [removing, setRemoving] = useState<ProxyRoute>();
  const [asksToRemove, setAsksToRemove] = useState(false);
  const { run, pending } = useServerAction();
  const { data: status } = useQuery({
    // A change to a route asks again.
    queryKey: ["route-status", routes.map(({ name, backend }) => `${name} ${backend}`)],
    queryFn: () => apiFetch<Record<string, boolean>>("/api/routes/status"),
    refetchInterval: 30_000,
  });

  // The count makes the form a new one each time, so nothing of the last route is left in it.
  const edit = (route?: ProxyRoute) => setPanel(({ count }) => ({ open: true, route, count: count + 1 }));

  const columns: DataTableColumn<ProxyRoute>[] = [
    {
      key: "name",
      header: "Name",
      mobile: "title",
      className: "font-medium",
      sortValue: ({ name }) => name,
      cell: (route) => (
        <span className="inline-flex max-w-full items-center gap-1">
          <a href={getAddress(origin, route.name)} target="_blank" rel="noopener" className="truncate underline-offset-4 hover:underline">
            /{route.name}
          </a>
          <CopyButton text={getAddress(origin, route.name)} variant="ghost" size="icon-xs" aria-label={`Copy the address of /${route.name}`} />
        </span>
      ),
    },
    { key: "backend", header: "Backend", mobile: "subtitle", sortValue: ({ backend }) => backend, cell: ({ backend }) => backend },
    {
      key: "access",
      header: "Access",
      mobile: "end-subtitle",
      sortValue: ({ access }) => access,
      cell: ({ access, expires_at }) => (
        <>
          {ACCESS_LABELS[access]}
          {expires_at && <span className="text-muted-foreground">, until {formatDateTime(new Date(expires_at * 1000))}</span>}
        </>
      ),
    },
    { key: "status", header: "Status", mobile: "end", cell: (route) => <RouteStatus route={route} up={status?.[route.name]} /> },
  ];

  return (
    <>
      {routes.length === 0 ? (
        <EmptyState
          icon={Waypoints}
          title="No routes yet"
          description={`Give an app on this server or your network an address, such as ${origin}/shop/`}
          action={<Button onClick={() => edit()}><Plus /> Add route</Button>}
        />
      ) : (
        <div className="space-y-4">
          <Button onClick={() => edit()}><Plus /> Add route</Button>
          <DataTable
            columns={columns}
            data={routes}
            getRowId={({ name }) => name || "/"}
            searchText={({ name, backend }) => `/${name} ${backend}`}
            searchPlaceholder="Search routes"
            pageSize={25}
            actions={(route) => (
              <>
                <Button variant="ghost" size="sm" aria-label={`Edit /${route.name}`} onClick={() => edit(route)}>
                  Edit
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={(props) => (
                      <Button variant="ghost" size="icon-sm" aria-label={`More for /${route.name}`} {...props}>
                        <EllipsisVertical />
                      </Button>
                    )}
                  />
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      disabled={pending}
                      onClick={() => run(() => setRouteEnabled(route.name, !route.enabled), `/${route.name} is ${route.enabled ? "off" : "on"}`)}
                    >
                      {route.enabled ? "Turn off" : "Turn on"}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => {
                        setRemoving(route);
                        setAsksToRemove(true);
                      }}
                    >
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
          />
        </div>
      )}
      <RoutePanel
        key={panel.count}
        open={panel.open}
        onClose={() => setPanel((current) => ({ ...current, open: false }))}
        route={panel.route}
        settings={settings}
        origin={origin}
      />
      <ConfirmDialog
        open={asksToRemove}
        onOpenChange={setAsksToRemove}
        title={`Delete /${removing?.name ?? ""}`}
        description={`${getAddress(origin, removing?.name ?? "")} stops working at once. The app itself is left alone. To keep the settings, turn the route off instead.`}
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={async () => {
          const result = removing && (await removeRoute(removing.name));
          if (!result?.error) toast.success(`/${removing?.name} deleted`);
          return result;
        }}
      />
    </>
  );
}

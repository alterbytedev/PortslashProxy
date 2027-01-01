"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CircleQuestionMark, EllipsisVertical, Plus, Waypoints } from "lucide-react";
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
  SidePanel,
  StatGroup,
  Status,
  type DataTableColumn,
} from "@/components/ui";
import { useServerAction } from "@/hooks";
import { apiFetch } from "@/lib/api";
import { removeRoute, setRouteEnabled } from "@/lib/server/route-actions";
import { getRouteAddress, getRouteLabel } from "@/lib/route-address";
import type { AppsDomain, ProxyRoute, ProxySettings, RouteStatuses, RunningApp, StreamService } from "@/lib/types";
import { cn, formatDateTime } from "@/lib/utils";
import { DownAppModal } from "./DownAppModal";
import { RouteGuide } from "./RouteGuide";
import { RoutePanel } from "./RoutePanel";
import { ServiceList } from "./ServiceList";

const ACCESS_LABELS = { login: "Require login", password: "Password", public: "Public" };

function RouteStatus({ route, up, servers, label, onAsk }: { route: ProxyRoute; up: boolean | undefined; servers?: boolean[]; label: string; onAsk: () => void }) {
  if (!route.enabled) return <Status tone="neutral">Off</Status>;
  if (up === undefined) return <Status tone="neutral">Checking</Status>;
  const running = servers && `${servers.filter(Boolean).length} of ${servers.length} running`;
  if (up && (!servers || servers.every(Boolean))) return <Status tone="success">{running ?? "Up"}</Status>;
  const tone = up ? "warning" : "destructive";
  return (
    <span className="inline-flex items-center gap-3">
      {/* A phone has no room for both: there the button says it, with the dot. */}
      <span className="max-sm:hidden">
        <Status tone={tone}>{up ? running : "App not responding"}</Status>
      </span>
      <Button variant="outline" size="xs" aria-label={up ? `See why a server of ${label} is not responding` : `See why ${label} is not responding`} onClick={onAsk}>
        <span aria-hidden="true" className={cn("size-1.5 rounded-full sm:hidden", up ? "bg-warning" : "bg-destructive")} />
        <span className="sm:hidden">{up ? `${running}:` : "Down:"}</span> See why
      </Button>
    </span>
  );
}

interface RouteTableProps {
  routes: ProxyRoute[];
  settings: ProxySettings;
  apps: AppsDomain | null;
  origin: string;
  services: StreamService[];
  /** Whether setup.sh prepared Nginx for TCP and UDP, and what people put before a port. */
  streams: { ready: boolean; host: string };
}

export function RouteTable({ routes, settings, apps, origin, services, streams }: RouteTableProps) {
  const [panel, setPanel] = useState<{ open: boolean; route?: ProxyRoute; service?: StreamService; count: number }>({ open: false, count: 0 });
  const [removing, setRemoving] = useState<ProxyRoute>();
  /** The name of the route whose silent app is being looked into. */
  const [asked, setAsked] = useState<string>();
  const [showsGuide, setShowsGuide] = useState(false);
  const [asksToRemove, setAsksToRemove] = useState(false);
  const { run, pending } = useServerAction();
  const { data: status, refetch, isFetching } = useQuery({
    // A change to a route asks again.
    queryKey: ["route-status", routes.map(({ name, backend, more }) => [name, backend, ...more].join(" ")), services.map(({ name, servers }) => [name, ...servers].join(" "))],
    queryFn: () => apiFetch<RouteStatuses>("/api/routes/status"),
    refetchInterval: 30_000,
  });

  // Only for a new route: one that exists has its backend.
  const { data: running } = useQuery({
    queryKey: ["running-apps", panel.count],
    queryFn: () => apiFetch<RunningApp[]>("/api/routes/running"),
    enabled: panel.open && !panel.route && !panel.service,
  });

  // The count makes the form a new one each time, so nothing of the last route is left in it.
  const edit = (route?: ProxyRoute) => setPanel(({ count }) => ({ open: true, route, count: count + 1 }));
  const editService = (service: StreamService) => setPanel(({ count }) => ({ open: true, service, count: count + 1 }));

  const enabled = routes.filter((route) => route.enabled);
  const analyzed = routes.find(({ name }) => name === asked);
  /** A dash while the answer is on its way, never a zero that may be wrong. */
  const count = (up: boolean) => (status ? enabled.filter(({ name }) => status.up[name] === up).length : "–");
  const stats = [
    { label: "Routes", value: routes.length, hint: `${routes.length - enabled.length} turned off` },
    { label: "Running", value: count(true), hint: "Apps that answer now" },
    { label: "Not responding", value: count(false), hint: "Check that these apps run" },
    { label: "Public", value: enabled.filter(({ access }) => access === "public").length, hint: "Anyone can open these" },
  ];

  const columns: DataTableColumn<ProxyRoute>[] = [
    {
      key: "name",
      header: "Address",
      mobile: "title",
      className: "font-medium",
      sortValue: (route) => getRouteLabel(apps, route),
      cell: (route) => (
        <span className="inline-flex max-w-full items-center gap-1">
          <a href={getRouteAddress(origin, apps, route)} target="_blank" rel="noopener" className="truncate underline-offset-4 hover:underline">
            {getRouteLabel(apps, route)}
          </a>
          <CopyButton text={getRouteAddress(origin, apps, route)} variant="ghost" size="icon-xs" aria-label={`Copy the address of ${getRouteLabel(apps, route)}`} />
        </span>
      ),
    },
    { key: "backend", header: "Runs at", mobile: "subtitle", sortValue: ({ backend }) => backend, cell: ({ backend, more }) => (more.length > 0 ? `${backend} and ${more.length} more` : backend) },
    {
      key: "access",
      header: "Who can open it",
      mobile: "end-subtitle",
      sortValue: ({ access }) => access,
      cell: ({ access, people, expires_at }) => (
        <>
          {access === "login" && people.length > 0 ? `${people.length} ${people.length === 1 ? "person" : "people"}` : ACCESS_LABELS[access]}
          {expires_at && <span className="text-muted-foreground">, until {formatDateTime(new Date(expires_at * 1000))}</span>}
        </>
      ),
    },
    {
      key: "status",
      header: "Status",
      mobile: "end",
      cell: (route) => <RouteStatus route={route} up={status?.up[route.name]} servers={status?.servers[route.name]} label={getRouteLabel(apps, route)} onAsk={() => setAsked(route.name)} />,
    },
  ];

  return (
    <>
      {routes.length === 0 && services.length === 0 ? (
        <div className="space-y-6">
          <EmptyState
            icon={Waypoints}
            title="No routes yet"
            description="A route gives an app on this server or your network a web address. You need a name for it, and the port it runs on."
            action={<Button onClick={() => edit()}><Plus /> Add route</Button>}
          />
          <RouteGuide apps={apps} origin={origin} />
        </div>
      ) : (
        <div className="space-y-4">
          <StatGroup items={stats} />
          <div className="flex gap-2">
            <Button onClick={() => edit()}><Plus /> Add route</Button>
            <Button variant="outline" onClick={() => setShowsGuide(true)}><CircleQuestionMark /> How it works</Button>
          </div>
          <DataTable
            columns={columns}
            data={routes}
            getRowId={({ name }) => name || "/"}
            searchText={(route) => `/${route.name} ${getRouteLabel(apps, route)} ${route.backend} ${route.more.join(" ")}`}
            searchPlaceholder="Search routes"
            pageSize={25}
            actions={(route) => (
              <>
                <Button variant="ghost" size="sm" aria-label={`Edit ${getRouteLabel(apps, route)}`} onClick={() => edit(route)}>
                  Edit
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={(props) => (
                      <Button variant="ghost" size="icon-sm" aria-label={`More for ${getRouteLabel(apps, route)}`} {...props}>
                        <EllipsisVertical />
                      </Button>
                    )}
                  />
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      disabled={pending}
                      onClick={() => run(() => setRouteEnabled(route.name, !route.enabled), `${getRouteLabel(apps, route)} is ${route.enabled ? "off" : "on"}`)}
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
          {services.length > 0 && <ServiceList services={services} answers={status?.services} host={streams.host} onEdit={editService} />}
        </div>
      )}
      <RoutePanel
        key={panel.count}
        open={panel.open}
        onClose={() => setPanel((current) => ({ ...current, open: false }))}
        route={panel.route}
        running={panel.route ? undefined : running}
        settings={settings}
        apps={apps}
        origin={origin}
        service={panel.service}
        streams={streams}
      />
      {analyzed && (
        <DownAppModal
          route={analyzed}
          apps={apps}
          up={status?.up[analyzed.name] === true}
          servers={status?.servers[analyzed.name]}
          checking={isFetching}
          onCheck={() => void refetch()}
          onClose={() => setAsked(undefined)}
          onEdit={() => {
            setAsked(undefined);
            edit(analyzed);
          }}
        />
      )}
      <SidePanel open={showsGuide} onOpenChange={setShowsGuide} title="Routes explained">
        <RouteGuide apps={apps} origin={origin} />
      </SidePanel>
      <ConfirmDialog
        open={asksToRemove}
        onOpenChange={setAsksToRemove}
        title={`Delete ${removing ? getRouteLabel(apps, removing) : ""}`}
        description={`${removing ? getRouteAddress(origin, apps, removing) : ""} stops working at once. The app itself is left alone. To keep the settings, turn the route off instead.`}
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={async () => {
          const result = removing && (await removeRoute(removing.name));
          if (!result?.error) toast.success(`${removing ? getRouteLabel(apps, removing) : "Route"} deleted`);
          return result;
        }}
      />
    </>
  );
}

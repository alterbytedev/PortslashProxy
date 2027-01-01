"use client";

import { useState } from "react";
import { EllipsisVertical } from "lucide-react";
import { toast } from "sonner";
import { Button, ConfirmDialog, CopyButton, DataTable, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Status, type DataTableColumn } from "@/components/ui";
import { useServerAction } from "@/hooks";
import { removeService, setServiceEnabled } from "@/lib/server/service-actions";
import type { StreamService } from "@/lib/types";

const PROTOCOL_LABELS = { tcp: "TCP", udp: "UDP", both: "TCP and UDP" };

function ServiceStatus({ service, answers }: { service: StreamService; answers: boolean[] | undefined }) {
  if (!service.enabled) return <Status tone="neutral">Off</Status>;
  // UDP says nothing that tells that it is there.
  if (service.protocol === "udp") return <Status tone="neutral">Cannot be checked</Status>;
  if (!answers) return <Status tone="neutral">Checking</Status>;
  const up = answers.filter(Boolean).length;
  const tone = up === answers.length ? "success" : up > 0 ? "warning" : "destructive";
  if (answers.length > 1) return <Status tone={tone}>{`${up} of ${answers.length} running`}</Status>;
  return <Status tone={tone}>{up ? "Up" : "Not responding"}</Status>;
}

interface ServiceListProps {
  services: StreamService[];
  /** Whether each server of a TCP service answers, by its name. */
  answers?: Record<string, boolean[]>;
  host: string;
  onEdit: (service: StreamService) => void;
}

/** The TCP and UDP services, below the web routes. */
export function ServiceList({ services, answers, host, onEdit }: ServiceListProps) {
  const [removing, setRemoving] = useState<StreamService>();
  const [asksToRemove, setAsksToRemove] = useState(false);
  const { run, pending } = useServerAction();

  const columns: DataTableColumn<StreamService>[] = [
    { key: "name", header: "Name", mobile: "title", className: "font-medium", sortValue: ({ name }) => name, cell: ({ name }) => name },
    {
      key: "address",
      header: "Connect to",
      mobile: "subtitle",
      sortValue: ({ port }) => port,
      cell: ({ port, protocol, name }) => (
        <span className="inline-flex max-w-full items-center gap-1">
          <span className="truncate">{`${host}:${port}`}</span>
          <CopyButton text={`${host}:${port}`} variant="ghost" size="icon-xs" aria-label={`Copy the address of ${name}`} />
          <span className="text-muted-foreground">{PROTOCOL_LABELS[protocol]}</span>
        </span>
      ),
    },
    { key: "servers", header: "Runs at", mobile: "hidden", cell: ({ servers }) => (servers.length > 1 ? `${servers[0]} and ${servers.length - 1} more` : servers[0]) },
    { key: "allow", header: "Who can connect", mobile: "end-subtitle", cell: ({ allow }) => (allow.length === 0 ? "Anyone" : `${allow.length} IP ${allow.length === 1 ? "address" : "addresses"}`) },
    { key: "status", header: "Status", mobile: "end", cell: (service) => <ServiceStatus service={service} answers={answers?.[service.name]} /> },
  ];

  return (
    <section className="space-y-3" aria-labelledby="services-title">
      <h2 id="services-title" className="font-semibold">
        TCP and UDP services
      </h2>
      <DataTable
        columns={columns}
        data={services}
        getRowId={({ name }) => name}
        pageSize={25}
        actions={(service) => (
          <>
            <Button variant="ghost" size="sm" aria-label={`Edit ${service.name}`} onClick={() => onEdit(service)}>
              Edit
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={(props) => (
                  <Button variant="ghost" size="icon-sm" aria-label={`More for ${service.name}`} {...props}>
                    <EllipsisVertical />
                  </Button>
                )}
              />
              <DropdownMenuContent align="end">
                <DropdownMenuItem disabled={pending} onClick={() => run(() => setServiceEnabled(service.name, !service.enabled), `${service.name} is ${service.enabled ? "off" : "on"}`)}>
                  {service.enabled ? "Turn off" : "Turn on"}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    setRemoving(service);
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
      <ConfirmDialog
        open={asksToRemove}
        onOpenChange={setAsksToRemove}
        title={`Delete ${removing?.name ?? ""}`}
        description={`${host}:${removing?.port ?? ""} stops working at once. The program itself is left alone. To keep the settings, turn the service off instead.`}
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={async () => {
          const result = removing && (await removeService(removing.name));
          if (!result?.error) toast.success(`${removing?.name ?? "Service"} deleted`);
          return result;
        }}
      />
    </section>
  );
}

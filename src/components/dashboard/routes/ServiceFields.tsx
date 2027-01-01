"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button, Callout, Choice, Form, FormField, Input, ModalActions, SubmitButton, Textarea } from "@/components/ui";
import { useServerAction } from "@/hooks";
import { testBackend } from "@/lib/server/route-actions";
import { saveService } from "@/lib/server/service-actions";
import type { StreamService, StreamSetup } from "@/lib/types";
import { serviceSchema, type Protocol } from "@/lib/validation/service";
import { PortNotes } from "./PortNotes";
import { ServerFields } from "./ServerFields";

const PROTOCOL_CHOICES: { value: Protocol; label: string; description: string }[] = [
  { value: "tcp", label: "TCP", description: "Databases, SSH, mail and most other programs. Pick this when in doubt." },
  { value: "udp", label: "UDP", description: "DNS, syslog, VPN and many games." },
  { value: "both", label: "TCP and UDP", description: "One port for both, as DNS often has." },
];

interface ServiceFieldsProps extends StreamSetup {
  /** Left out: a new one. */
  service?: StreamService;
  onClose: () => void;
}

/** The form of a TCP or UDP service: a port, its servers, and who can connect. */
export function ServiceFields({ service, ready, host, lowestPort, firewall, onClose }: ServiceFieldsProps) {
  const [protocol, setProtocol] = useState<Protocol>(service?.protocol ?? "tcp");
  const [port, setPort] = useState(service ? String(service.port) : "");
  const [servers, setServers] = useState(service?.servers ?? [""]);
  /** Closed to all but the addresses, unless someone says otherwise. */
  const [anyone, setAnyone] = useState(service ? service.allow.length === 0 : false);
  const { run, pending } = useServerAction();

  return (
    <Form
      schema={serviceSchema}
      action={async (form) => {
        const result = await saveService(service?.name ?? null, form);
        if (result?.success) for (const warning of (result.data ?? []) as string[]) toast.warning(warning, { duration: 15_000 });
        return result;
      }}
      onSuccess={() => {
        toast.success(service ? "Service saved" : "Service added");
        onClose();
      }}
      className="space-y-4"
    >
      {!ready && <Callout variant="warning">TCP and UDP are not set up on this server yet. On the server, run sudo ./setup.sh again.</Callout>}
      <FormField name="name" label="Name" hint="Only for you, in this list. Small letters, numbers and dashes.">
        <Input defaultValue={service?.name} placeholder="database" autoCapitalize="none" autoComplete="off" spellCheck={false} />
      </FormField>
      <fieldset className="space-y-2">
        <legend className="mb-2 font-medium">Protocol</legend>
        {PROTOCOL_CHOICES.map(({ value, ...choice }) => (
          <Choice key={value} type="radio" name="protocol" value={value} checked={protocol === value} onChange={() => setProtocol(value)} {...choice} />
        ))}
      </fieldset>
      <FormField name="port" label="Public port" hint={port.trim() ? `People connect to ${host}:${port.trim()}` : `The port that people connect to, such as 15432.${lowestPort > 1 ? ` At least ${lowestPort}.` : ""}`}>
        <Input inputMode="numeric" value={port} onChange={(event) => setPort(event.target.value)} placeholder="15432" />
      </FormField>
      <PortNotes firewall={firewall} lowestPort={lowestPort} protocol={protocol} port={port} host={host} />
      <div className="space-y-2">
        <FormField name="servers" label="Servers" hint="Where it runs, with the port: 5432 on this server, or 192.168.1.20:5432. Several take turns.">
          <ServerFields value={servers} onChange={setServers} onTest={protocol === "udp" ? undefined : (server) => run(() => testBackend(server), "Connected. It answers")} testing={pending} from={1} keep={1} placeholder="192.168.1.20:5432" />
        </FormField>
        {servers.length < 10 && (
          <Button variant="outline" size="sm" onClick={() => setServers([...servers, ""])}>
            <Plus /> Add another server
          </Button>
        )}
      </div>
      <fieldset className="space-y-2">
        <legend className="mb-2 font-medium">Who can connect</legend>
        <Choice type="radio" name="who" value="only" checked={!anyone} onChange={() => setAnyone(false)} label="Only these IP addresses" description="The safe choice. There is no sign-in for TCP or UDP." />
        <Choice type="radio" name="who" value="anyone" checked={anyone} onChange={() => setAnyone(true)} label="Anyone" description="Everyone who can reach this port." />
      </fieldset>
      {anyone ? (
        <Callout variant="warning">Anyone on the network or the internet can try to connect. Make sure the service asks for a password of its own.</Callout>
      ) : (
        <FormField name="allow" label="IP addresses" hint="One per line, such as 203.0.113.5, or a range such as 192.168.1.0/24.">
          <Textarea defaultValue={service?.allow.join("\n")} placeholder="203.0.113.5" spellCheck={false} />
        </FormField>
      )}
      <ModalActions>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <SubmitButton disabled={!ready}>{service ? "Save" : "Add service"}</SubmitButton>
      </ModalActions>
    </Form>
  );
}

import { Callout, CodeBlock, CopyButton } from "@/components/ui";
import type { Firewall } from "@/lib/types";
import type { Protocol } from "@/lib/validation/service";

interface PortNotesProps {
  firewall: Firewall;
  /** Above 1: Nginx runs without root here, and cannot take a lower port. */
  lowestPort: number;
  protocol: Protocol;
  port: string;
  host: string;
}

function Command({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <CodeBlock>{text}</CodeBlock>
      </div>
      <CopyButton text={text} variant="outline" size="icon-sm" aria-label={`Copy: ${text}`} />
    </div>
  );
}

/** What has to be true for the port to be reached: its number, and the firewalls on the way. */
export function PortNotes({ firewall, lowestPort, protocol, port, host }: PortNotesProps) {
  const number = /^\d+$/.test(port.trim()) ? port.trim() : "PORT";
  const ways = protocol === "both" ? ["tcp", "udp"] : [protocol];
  const open =
    firewall === "firewalld"
      ? // One part on each line, or a narrow panel hides the end.
        `sudo firewall-cmd --permanent \\\n${ways.map((way) => `  --add-port=${number}/${way} \\\n`).join("")}  && sudo firewall-cmd --reload`
      : ways.map((way) => `sudo ufw allow ${number}/${way}`).join("\n");

  return (
    <Callout variant="info">
      <div className="space-y-2">
        {lowestPort > 1 && <p>Nginx runs without root here: use port {lowestPort} or higher.</p>}
        {firewall === "ufw" && <p>Firewall (ufw): portslash opens and closes this port for you.</p>}
        {(firewall === "ufw-manual" || firewall === "firewalld") && (
          <>
            <p>Firewall ({firewall === "firewalld" ? "firewalld" : "ufw"}): open the port yourself. On the server, run:</p>
            <Command text={open} />
          </>
        )}
        {firewall === "none" && <p>No ufw or firewalld is on here, so this server needs nothing opened.</p>}
        <p>Cloud or router firewall? Open the port there too.</p>
        {protocol !== "udp" && (
          <>
            <p>After saving, check from another computer:</p>
            <Command text={`nc -vz ${host} ${number}`} />
          </>
        )}
      </div>
    </Callout>
  );
}

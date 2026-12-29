import type { ReactNode } from "react";
import { CodeBlock, CopyButton, Link } from "@/components/ui";
import type { AppsDomain } from "@/lib/types";

const linkClass = "underline underline-offset-4";

interface DomainStepsProps {
  kind: AppsDomain["kind"];
  domain: string;
  /** Where Nginx waits for the tunnel. */
  port: number;
}

/** What someone does once, so a domain leads to this server. portslash shows the commands, and runs none. */
export function DomainSteps({ kind, domain, port }: DomainStepsProps) {
  if (kind === "direct") {
    return (
      <ol className="list-decimal space-y-2 pt-2 pl-5 text-foreground">
        <li>Rent a domain, if you have none yet.</li>
        <li>Where you manage the domain, add an A record for *.{domain} with the public IP address of this server. The * stands for every app name.</li>
        <li>Open ports 80 and 443 in the firewall.</li>
        <li>Save the domain here, then use Test domain.</li>
      </ol>
    );
  }
  return (
    <ol className="list-decimal space-y-4 pt-2 pl-5 text-foreground">
      <li>
        Rent a domain, if you have none yet, and{" "}
        <Guide href="https://developers.cloudflare.com/fundamentals/manage-domains/add-site/">add it to a free Cloudflare account</Guide>.
      </li>
      <li>
        <Guide href="https://developers.cloudflare.com/tunnel/downloads/">Install cloudflared</Guide> on this server. It is the program that makes the tunnel. Run the
        next commands there too.
      </li>
      <Command command="cloudflared tunnel login">Connect it to your account. It gives a link: open it and choose {domain}.</Command>
      <Command command="cloudflared tunnel create portslash">Make a tunnel with the name portslash.</Command>
      <Command command={`cloudflared tunnel route dns portslash '*.${domain}'`}>Send every app name to the tunnel. The * stands for any name.</Command>
      <Command command={`cloudflared tunnel run --url http://localhost:${port} portslash`}>
        Start the tunnel. It has to keep running, so{" "}
        <Guide href="https://developers.cloudflare.com/tunnel/features/locally-managed-tunnels/as-a-service/">make it a service</Guide> once it works.
      </Command>
      <li>Save the domain here, then use Test domain.</li>
    </ol>
  );
}

function Guide({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} target="_blank" rel="noreferrer" className={linkClass}>
      {children}
    </Link>
  );
}

/** One step with one command to copy. */
function Command({ command, children }: { command: string; children: ReactNode }) {
  return (
    <li>
      <p>{children}</p>
      <div className="mt-2 flex items-start gap-2">
        <CodeBlock className="flex-1">{command}</CodeBlock>
        <CopyButton text={command} variant="outline" size="icon-sm" aria-label={`Copy ${command}`} />
      </div>
    </li>
  );
}

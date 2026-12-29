"use client";

import { useState } from "react";
import { toast } from "sonner";
import { SettingsBody, SettingsSection } from "@/components/layout/SettingsSection";
import { Button, Choice, Disclosure, Form, FormField, Input, SubmitButton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { useServerAction } from "@/hooks";
import { removeApps, saveApps, testApps } from "@/lib/server/server-actions";
import type { AppsDomain, ProxySettings } from "@/lib/types";
import { appsSchema } from "@/lib/validation/server";
import { DomainSteps } from "./DomainSteps";

/** The same words as in README.md, "Which address suits your apps". */
const LIMITS = [
  { way: "One shared address, such as Tailscale Funnel", onRoot: "One: the route on /" },
  { way: "Only an IP address", onRoot: "One: the route on /" },
  { way: "Your own domain, through Cloudflare Tunnel or pointing to a public IP address", onRoot: "No limit: each gets an address such as shop.example.com" },
];

/** The domain below which an app can have an address of its own, and why someone would want that. */
export function AppsDomainSettings({ apps, settings }: { apps: AppsDomain | null; settings: ProxySettings }) {
  const [kind, setKind] = useState<AppsDomain["kind"]>(apps?.kind ?? "tunnel");
  const [domain, setDomain] = useState(apps?.domain ?? "");
  const { run, pending } = useServerAction();

  return (
    <SettingsSection title="Domain for apps" description="For apps with their own address, such as shop.example.com. The main address stays as it is.">
      <SettingsBody>
        <div className="space-y-3">
          <p>
            With a domain, every app can have a name of its own, such as shop.example.com. Almost any app works that way, without changing it. You set this up once.
          </p>
          <Disclosure title="Compare the options">
            <div className="space-y-3 pt-2 text-foreground">
              <p>
                On the shared address, apps are under a path, such as /shop/. There is no limit, as long as the app supports a base path (basePath in Next.js) or only
                has relative links. An app that has to be on / needs an address of its own.
              </p>
              <Table stacked>
                <TableHeader>
                  <TableRow>
                    <TableHead>How people reach this server</TableHead>
                    <TableHead>Apps that have to be on /</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {LIMITS.map(({ way, onRoot }) => (
                    <TableRow key={way}>
                      <TableCell label="Reached by" className="h-auto py-2 whitespace-normal pointer-coarse:h-auto">{way}</TableCell>
                      <TableCell label="On /" className="h-auto py-2 whitespace-normal pointer-coarse:h-auto">{onRoot}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <p className="text-muted-foreground">
                Tailscale Funnel only has the ports 443, 8443 and 10000, so a port for each app does not solve it. An IP address alone has no names for apps: point a
                domain to it. A Next.js app has to run with next start: with next dev its buttons do nothing on another address than localhost.
              </p>
            </div>
          </Disclosure>
        </div>
      </SettingsBody>
      <SettingsBody>
        <Form
          schema={appsSchema}
          action={async (form) => {
            const result = await saveApps(form);
            if (result?.success) {
              if (result.data) toast.warning(String(result.data), { duration: 15_000 });
              else toast.success("Saved. The domain leads to this server.");
            }
            return result;
          }}
          className="space-y-4"
        >
          <fieldset className="space-y-2">
            <legend className="mb-2 font-medium">How should the domain reach this server?</legend>
            <Choice type="radio" name="appsKind" value="tunnel" checked={kind === "tunnel"} onChange={() => setKind("tunnel")} label="Cloudflare Tunnel" description="A private line from Cloudflare to this server. The easiest: no public IP address or open ports needed." />
            <Choice
              type="radio"
              name="appsKind"
              value="direct"
              checked={kind === "direct"}
              onChange={() => setKind("direct")}
              disabled={settings.https_port !== 443}
              label="Public IP address"
              description={settings.https_port === 443 ? "Your domain points straight to this server. Each app gets a certificate from Let's Encrypt: by going on you accept its terms." : "Needs port 443 of this server, which portslash does not have here."}
            />
          </fieldset>
          <FormField
            name="domain"
            label="Your domain"
            hint="Only the name itself, without https. Names you use already, such as blog, keep working."
            labelAction={
              apps && (
                <Button variant="link" size="xs" loading={pending} onClick={() => run(testApps, "It leads to this server")}>
                  Test domain
                </Button>
              )
            }
          >
            <Input value={domain} onChange={(event) => setDomain(event.target.value)} placeholder="example.com" autoCapitalize="none" autoComplete="off" spellCheck={false} />
          </FormField>
          <Disclosure title="Set it up, step by step" defaultOpen={!apps}>
            <DomainSteps kind={kind} domain={domain.trim() || "example.com"} port={settings.tunnel_port} />
          </Disclosure>
          <div className="flex justify-end gap-2">
            {apps && (
              <Button variant="outline" disabled={pending} onClick={() => run(removeApps, "Domain removed", () => setDomain(""))}>
                Remove
              </Button>
            )}
            <SubmitButton>Save domain</SubmitButton>
          </div>
        </Form>
      </SettingsBody>
    </SettingsSection>
  );
}

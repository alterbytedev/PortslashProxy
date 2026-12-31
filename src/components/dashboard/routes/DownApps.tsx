"use client";

import { useState } from "react";
import { AppWindow, Check, RefreshCw, UserRound, Waypoints, X, type LucideIcon } from "lucide-react";
import { Button, CodeBlock, CopyButton, NativeSelect, NativeSelectOption } from "@/components/ui";
import { getRouteLabel } from "@/lib/route-address";
import type { AppsDomain, ProxyRoute } from "@/lib/types";
import { cn } from "@/lib/utils";

const THIS_SERVER = ["localhost", "127.0.0.1", "[::1]"];

/** One stop on the way from a visitor to the app. */
function Stop({ icon: Icon, title, text, broken }: { icon: LucideIcon; title: string; text: string; broken?: boolean }) {
  return (
    <li className={cn("flex min-w-0 items-center gap-3 rounded-md border p-3 sm:flex-1 sm:flex-col sm:gap-1 sm:text-center", broken ? "border-dashed border-destructive" : "border-border")}>
      <Icon aria-hidden="true" className={cn("size-5 shrink-0", broken ? "text-destructive" : "text-muted-foreground")} />
      <div className="min-w-0">
        <p className="font-medium wrap-anywhere">{title}</p>
        <p className="text-xs wrap-anywhere text-muted-foreground">{text}</p>
      </div>
    </li>
  );
}

/** The line between two stops: whole, or broken. Upright on a phone. */
function Link({ text, broken }: { text: string; broken?: boolean }) {
  const Icon = broken ? X : Check;
  const line = cn("h-3 border-l sm:h-0 sm:w-auto sm:flex-1 sm:border-t sm:border-l-0", broken ? "border-dashed border-destructive" : "border-success");
  return (
    <li className="flex items-center gap-2 self-start pl-5 sm:w-32 sm:shrink-0 sm:flex-col sm:gap-1 sm:self-center sm:pl-0">
      <div className="flex flex-col items-center sm:w-full sm:flex-row" aria-hidden="true">
        <span className={line} />
        <Icon className={cn("size-4 shrink-0", broken ? "text-destructive" : "text-success")} />
        <span className={line} />
      </div>
      <p className={cn("text-xs", broken ? "text-destructive" : "text-muted-foreground")}>{text}</p>
    </li>
  );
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

/** What to try, from the most likely cause on. Another device has causes of its own: its network and its firewall. */
function getSteps(backend: string) {
  const { protocol, hostname, port: given } = new URL(backend);
  const port = given || (protocol === "https:" ? "443" : "80");
  const ask = `curl -${protocol === "https:" ? "k" : ""}I ${backend}`;
  const listen = `sudo ss -ltnp 'sport = :${port}'`;
  if (THIS_SERVER.includes(hostname)) {
    return [
      { title: "Start the app", text: "Start it the way you usually do, such as with systemd, pm2 or Docker." },
      { title: `Check that it uses port ${port}`, text: "Run this on the server. No line means that nothing listens there.", command: listen },
      { title: "Ask the app yourself", text: "Run this on the server. As soon as it answers, the route works.", command: ask },
    ];
  }
  return [
    { title: `Start the app on ${hostname}`, text: "Is that device on, and does the app run there?" },
    { title: "Let it listen on the network", text: "Run this on that device. It has to show 0.0.0.0 or its own address, not only 127.0.0.1.", command: listen },
    { title: "Reach it from this server", text: "Run this on the server. No answer at all: a firewall or the network is in the way.", command: ask },
  ];
}

interface DownAppsProps {
  /** At least one: the routes whose app does not answer. */
  routes: ProxyRoute[];
  apps: AppsDomain | null;
  checking: boolean;
  onCheck: () => void;
  onEdit: (route: ProxyRoute) => void;
}

/** Shows where the way to an app breaks, and what to do about it. One app at a time. */
export function DownApps({ routes, apps, checking, onCheck, onEdit }: DownAppsProps) {
  const [picked, setPicked] = useState("");
  const route = routes.find(({ name }) => name === picked) ?? routes[0];
  const label = getRouteLabel(apps, route);
  const where = new URL(route.backend).host;

  return (
    <section aria-label="Apps that do not respond" className="space-y-4 rounded-lg border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold wrap-anywhere">
            {routes.length === 1 ? `${label} is not responding` : `${routes.length} apps are not responding`}
          </h2>
          <p className="text-muted-foreground">portslash works. The way stops between portslash and your app.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {routes.length > 1 && (
            <NativeSelect aria-label="Which app" value={route.name} onChange={(event) => setPicked(event.target.value)}>
              {routes.map((one) => (
                <NativeSelectOption key={one.name} value={one.name}>
                  {getRouteLabel(apps, one)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
          <Button variant="outline" size="sm" loading={checking} onClick={onCheck}>
            <RefreshCw /> Check again
          </Button>
        </div>
      </div>

      <ul className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
        <Stop icon={UserRound} title="Visitor" text={`Opens ${label}`} />
        <Link text="Reaches portslash" />
        <Stop icon={Waypoints} title="portslash" text="Running" />
        <Link text="No answer" broken />
        <Stop icon={AppWindow} title={where} text="Your app is not answering" broken />
      </ul>

      <ol className="grid gap-4 lg:grid-cols-3">
        {getSteps(route.backend).map(({ title, text, command }, index) => (
          <li key={title} className="min-w-0 space-y-1">
            <p className="font-medium">
              {index + 1}. {title}
            </p>
            <p className="text-muted-foreground">{text}</p>
            {command && <Command text={command} />}
          </li>
        ))}
      </ol>

      <p className="text-muted-foreground">
        The port is another one?{" "}
        <Button variant="link" size="xs" onClick={() => onEdit(route)}>
          Edit {label}
        </Button>
      </p>
    </section>
  );
}

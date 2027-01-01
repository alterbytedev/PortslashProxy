"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Callout,
  Choice,
  Disclosure,
  Form,
  FormField,
  Input,
  Link,
  ModalActions,
  MultiCombobox,
  NativeSelect,
  NativeSelectOption,
  PasswordInput,
  SidePanel,
  SubmitButton,
} from "@/components/ui";
import { useServerAction } from "@/hooks";
import { apiFetch } from "@/lib/api";
import { saveRoute, testBackend } from "@/lib/server/route-actions";
import { getAppHost, getRouteAddress, getRouteLabel } from "@/lib/route-address";
import type { AppsDomain, ProxyRoute, ProxySettings, RunningApp } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";
import { routeSchema, type Access } from "@/lib/validation/route";

const ACCESS_CHOICES: { value: Access; label: string; description: string }[] = [
  { value: "login", label: "Require login", description: "Only people with an account here. The safe choice for most apps." },
  { value: "password", label: "Password", description: "Anyone who knows the username and password that you set here." },
  { value: "public", label: "Public", description: "Everyone. For websites, and apps with a sign-in of their own." },
];

const EXPIRY = [
  ["3600", "In 1 hour"],
  ["7200", "In 2 hours"],
  ["28800", "In 8 hours"],
  ["86400", "In 1 day"],
  ["604800", "In 7 days"],
] as const;

interface RoutePanelProps {
  open: boolean;
  onClose: () => void;
  /** Left out: a new one. */
  route?: ProxyRoute;
  settings: ProxySettings;
  apps: AppsDomain | null;
  origin: string;
  /** Web apps on this server without a route, to pick from. */
  running?: RunningApp[];
}

/** The choice, and what the address becomes. */
function AddressLabel({ title, address }: { title: string; address?: string }) {
  return (
    <>
      {title}
      {address && <span className="block font-normal wrap-anywhere">{address}</span>}
    </>
  );
}

/** The servers besides the first one, one field each. `FormField` gives it the id of the first field. */
function MoreServers({ value, onChange, onTest, testing, id, ...field }: { value: string[]; onChange: (value: string[]) => void; onTest: (backend: string) => void; testing: boolean; id?: string; name?: string }) {
  return (
    <div className="space-y-2">
      {value.map((backend, index) => (
        // The fields have no identity of their own: their value is all there is.
        <div key={index} className="flex items-center gap-2">
          <Input
            {...field}
            id={index === 0 ? id : undefined}
            aria-label={`Server ${index + 2}`}
            value={backend}
            onChange={(event) => onChange(value.map((each, at) => (at === index ? event.target.value : each)))}
            placeholder="4002"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
          />
          <Button variant="link" size="xs" loading={testing} disabled={!backend.trim()} aria-label={`Test server ${index + 2}`} onClick={() => onTest(backend)}>
            Test
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label={`Remove server ${index + 2}`} onClick={() => onChange(value.filter((_, at) => at !== index))}>
            <X />
          </Button>
        </div>
      ))}
    </div>
  );
}

/** "Only some people", and who they are. */
function PeopleFields({ limited, onLimitedChange, current }: { limited: boolean; onLimitedChange: (limited: boolean) => void; current: string[] }) {
  const [people, setPeople] = useState(current);
  const { data: accounts, isError } = useQuery({
    queryKey: ["route-people"],
    queryFn: () => apiFetch<string[]>("/api/routes/people"),
    enabled: limited,
  });

  return (
    <div className="space-y-2">
      <Choice
        type="checkbox"
        name="limited"
        value="true"
        checked={limited}
        onChange={(event) => onLimitedChange(event.target.checked)}
        label="Only some people"
        description="Admins can always open it."
      />
      {limited && accounts && (
        <FormField name="people" label="People" hint="Accounts that can open this app.">
          <MultiCombobox
            name="people"
            options={accounts.map((email) => ({ value: email.toLowerCase(), label: email }))}
            value={people}
            onValueChange={setPeople}
            placeholder="Search by email"
            emptyMessage="No account found. Add it under Accounts first."
          />
        </FormField>
      )}
      {/* Until the accounts are there, saving must keep the list: an empty one opens the app to everyone. */}
      {limited && !accounts && (
        <>
          {people.map((email) => (
            <input key={email} type="hidden" name="people" value={email} />
          ))}
          {isError ? <Callout variant="destructive">The accounts are not available now. Try again in a moment.</Callout> : <p className="text-muted-foreground">Loading accounts</p>}
        </>
      )}
    </div>
  );
}

/** Adds a route or changes one, the name included. */
export function RoutePanel({ open, onClose, route, settings, apps, origin, running = [] }: RoutePanelProps) {
  const oldName = route && (route.name || "/");
  const [name, setName] = useState(oldName ?? "");
  const [backend, setBackend] = useState(route?.backend ?? "");
  const [more, setMore] = useState(route?.more ?? []);
  const [ownAddress, setOwnAddress] = useState(route?.own_address ?? apps !== null);
  const [keepPrefix, setKeepPrefix] = useState(route?.keep_prefix ?? false);
  const [access, setAccess] = useState<Access>(route?.access ?? settings.access);
  const [limited, setLimited] = useState((route?.people.length ?? 0) > 0);
  const { run, pending } = useServerAction();
  const test = (address: string) => run(() => testBackend(address), "Connected. The app answers");
  const plainName = name.trim().replaceAll("/", "");
  /** The route on /, which has no name. */
  const isRoot = name.trim() === "/";
  const exampleName = plainName || "shop";
  // An old address on / cannot send people on: everything is below it.
  const moves = route !== undefined && ownAddress !== route.own_address;
  const canRedirect = route !== undefined && route.name !== "" && plainName !== route.name && !moves;
  const oldAddress = route && getRouteAddress(origin, apps, route);

  return (
    <SidePanel open={open} onOpenChange={onClose} title={route ? `Edit ${getRouteLabel(apps, route)}` : "Add route"}>
      <Form
        schema={routeSchema}
        action={async (form) => {
          const result = await saveRoute(route?.name ?? null, form);
          if (result?.success) for (const warning of (result.data ?? []) as string[]) toast.warning(warning, { duration: 15_000 });
          return result;
        }}
        onSuccess={() => {
          toast.success(route ? "Route saved" : "Route added");
          onClose();
        }}
        className="space-y-4"
      >
        <FormField name="name" label="App name" hint={ownAddress ? "Becomes part of the web address. Small letters, numbers and dashes." : "Becomes part of the web address. Enter / for the address without a name."}>
          <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="shop" autoCapitalize="none" autoComplete="off" spellCheck={false} />
        </FormField>
        {canRedirect && (
          <Choice type="checkbox" name="redirect" value="true" defaultChecked label="Redirect the old address" description={`${oldAddress} leads to the new name.`} />
        )}
        <FormField
          name="backend"
          label="Where the app runs"
          hint="On this server: just its port, such as 4001. On another device: 192.168.1.20:8080"
          labelAction={
            <Button variant="link" size="xs" loading={pending} disabled={!backend.trim()} onClick={() => test(backend)}>
              Test connection
            </Button>
          }
        >
          <Input value={backend} onChange={(event) => setBackend(event.target.value)} placeholder="4001" autoCapitalize="none" autoComplete="off" spellCheck={false} />
        </FormField>
        {running.length > 0 && (
          <div role="group" aria-label="Running on this server" className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground">Running now:</span>
            {running.map(({ port, program }) => (
              <Button key={port} variant="outline" size="sm" aria-pressed={backend === String(port)} onClick={() => setBackend(String(port))}>
                {port}
                {program && <span className="font-normal text-muted-foreground">{program}</span>}
              </Button>
            ))}
          </div>
        )}
        <div className="space-y-2">
          {more.length > 0 && (
            <>
              <FormField name="more" label="More servers" hint="All take turns. If one stops, the others take over.">
                <MoreServers value={more} onChange={setMore} onTest={test} testing={pending} />
              </FormField>
              <Choice
                type="checkbox"
                name="sticky"
                value="true"
                defaultChecked={route?.sticky}
                label="Keep each visitor on the same server"
                description="Turn on if signing in or a shopping cart gets lost between servers."
              />
            </>
          )}
          {more.length < 9 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Button variant="outline" size="sm" onClick={() => setMore([...more, ""])}>
                <Plus /> Add another server
              </Button>
              {more.length === 0 && <span className="text-muted-foreground">Optional: share the work between copies of the app.</span>}
            </div>
          )}
        </div>
        <fieldset className="space-y-2">
          <legend className="mb-2 font-medium">Web address</legend>
          <Choice
            type="radio"
            name="ownAddress"
            value="false"
            checked={!ownAddress}
            onChange={() => setOwnAddress(false)}
            label={<AddressLabel title="Shared address" address={getRouteAddress(origin, apps, { name: isRoot ? "" : exampleName, own_address: false })} />}
            description="Only for apps that can run under a path, such as /shop."
          />
          {!ownAddress && !isRoot && (
            <div className="pl-6">
              <Choice
                type="checkbox"
                name="keepPrefix"
                value="true"
                checked={keepPrefix}
                onChange={(event) => setKeepPrefix(event.target.checked)}
                label={`My app has a base path set to /${exampleName}`}
                description="Turn on if you set this in the app, such as basePath in Next.js. Otherwise leave it off."
              />
            </div>
          )}
          <Choice
            type="radio"
            name="ownAddress"
            value="true"
            checked={ownAddress}
            onChange={() => setOwnAddress(true)}
            disabled={!apps}
            label={<AddressLabel title="Its own address" address={apps ? `https://${getAppHost(apps, exampleName)}/` : undefined} />}
            description={apps ? "Recommended. Works with almost any app, without changing it." : "Works with almost any app. Needs your own domain, set up once."}
          />
          {!apps && (
            <Link href="/dashboard/platform/server" className="inline-block underline underline-offset-4">
              Set up a domain
            </Link>
          )}
          <Disclosure title="Not sure which one?">
            <p>
              {apps ? "Pick its own address." : "Without a domain, start with the shared address."} If an app opens without colors or pictures, or its buttons do nothing,
              it cannot run under a path and needs its own address.
            </p>
          </Disclosure>
        </fieldset>
        {moves && <Callout variant="warning">{oldAddress} stops working when you save.</Callout>}
        <fieldset className="space-y-2">
          <legend className="mb-2 font-medium">Who can open it</legend>
          {ACCESS_CHOICES.map(({ value, ...choice }) => (
            <Choice key={value} type="radio" name="access" value={value} checked={access === value} onChange={() => setAccess(value)} {...choice} />
          ))}
        </fieldset>
        {access === "login" && <PeopleFields limited={limited} onLimitedChange={setLimited} current={route?.people ?? []} />}
        {access === "public" && <Callout variant="warning">Everyone who finds this address can use the app.</Callout>}
        {access === "password" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField name="user" label="Username">
              <Input defaultValue={route?.password?.user} autoCapitalize="none" autoComplete="off" />
            </FormField>
            <FormField name="password" label="Password" hint={route?.password ? "Leave empty to keep it" : "8 characters or more"}>
              <PasswordInput autoComplete="new-password" />
            </FormField>
          </div>
        )}
        <Disclosure title="Advanced">
          <div className="space-y-4 pt-2 text-foreground">
            <FormField name="expires" label="Turn off by itself">
              <NativeSelect defaultValue={route ? "keep" : "never"}>
                {route && <NativeSelectOption value="keep">{route.expires_at ? `Keep: ${formatDateTime(new Date(route.expires_at * 1000))}` : "Never"}</NativeSelectOption>}
                {(!route || route.expires_at) && <NativeSelectOption value="never">Never</NativeSelectOption>}
                {EXPIRY.map(([value, label]) => (
                  <NativeSelectOption key={value} value={value}>
                    {label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </FormField>
            <FormField name="maxUploadMb" label="Largest upload (MB)">
              <Input inputMode="numeric" defaultValue={route?.max_upload_mb ?? undefined} placeholder={String(settings.max_upload_mb)} />
            </FormField>
            <FormField name="timeout" label="Longest wait for the app (seconds)">
              <Input inputMode="numeric" defaultValue={route?.timeout ?? undefined} placeholder={String(settings.timeout)} />
            </FormField>
          </div>
        </Disclosure>
        <ModalActions>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <SubmitButton>{route ? "Save" : "Add route"}</SubmitButton>
        </ModalActions>
      </Form>
    </SidePanel>
  );
}

"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  Button,
  Callout,
  Choice,
  Disclosure,
  Form,
  FormField,
  Input,
  ModalActions,
  NativeSelect,
  NativeSelectOption,
  PasswordInput,
  SidePanel,
  SubmitButton,
} from "@/components/ui";
import { useServerAction } from "@/hooks";
import { saveRoute, testBackend } from "@/lib/server/route-actions";
import type { ProxyRoute, ProxySettings } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";
import { routeSchema, type Access } from "@/lib/validation/route";

const ACCESS_CHOICES: { value: Access; label: string; description: string }[] = [
  { value: "login", label: "Require login", description: "People sign in with an account of this dashboard first. For apps without a sign-in." },
  { value: "password", label: "Password", description: "One username and password for this app. For sharing, or for scripts." },
  { value: "public", label: "Public", description: "Anyone with the address. For apps with a sign-in of their own." },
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
  origin: string;
}

/** Adds a route or changes one, the name included. */
export function RoutePanel({ open, onClose, route, settings, origin }: RoutePanelProps) {
  const oldName = route && (route.name || "/");
  const [name, setName] = useState(oldName ?? "");
  const [backend, setBackend] = useState(route?.backend ?? "");
  const [access, setAccess] = useState<Access>(route?.access ?? settings.access);
  const { run, pending } = useServerAction();
  const plainName = name.trim().replaceAll("/", "");
  // An old address on / cannot send people on: everything is below it.
  const canRedirect = route !== undefined && route.name !== "" && plainName !== route.name;

  return (
    <SidePanel open={open} onOpenChange={onClose} title={route ? `Edit /${route.name}` : "Add route"}>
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
        <FormField name="name" label="Name" hint={plainName ? `${origin}/${plainName}/` : "Such as shop. Enter / for the address without a name."}>
          <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="shop" autoCapitalize="none" autoComplete="off" spellCheck={false} />
        </FormField>
        {canRedirect && (
          <Choice type="checkbox" name="redirect" value="true" defaultChecked label="Redirect the old address" description={`/${route.name}/ leads to the new name.`} />
        )}
        <FormField
          name="backend"
          label="Backend"
          hint="Where the app runs: a port, localhost:4001, or http://192.168.1.20:8080"
          labelAction={
            <Button variant="link" size="xs" loading={pending} disabled={!backend.trim()} onClick={() => run(() => testBackend(backend), "It answers")}>
              Test backend
            </Button>
          }
        >
          <Input value={backend} onChange={(event) => setBackend(event.target.value)} placeholder="localhost:4001" autoCapitalize="none" autoComplete="off" spellCheck={false} />
        </FormField>
        <fieldset className="space-y-2">
          <legend className="mb-2 font-medium">Who can open it</legend>
          {ACCESS_CHOICES.map(({ value, ...choice }) => (
            <Choice key={value} type="radio" name="access" value={value} checked={access === value} onChange={() => setAccess(value)} {...choice} />
          ))}
        </fieldset>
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
            <Choice
              type="checkbox"
              name="keepPrefix"
              value="true"
              defaultChecked={route?.keep_prefix}
              label="Send the name along"
              description="For an app that is set up to run below this name, such as with basePath."
            />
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

"use client";

import { useState, type ReactNode } from "react";
import { CircleHelp, Plus, X } from "lucide-react";
import { Button, Choice, Disclosure, FormField, Input, NativeSelect, NativeSelectOption, Popover } from "@/components/ui";
import type { ProxyRoute, ProxySettings } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

const EXPIRY = [
  ["3600", "In 1 hour"],
  ["7200", "In 2 hours"],
  ["28800", "In 8 hours"],
  ["86400", "In 1 day"],
  ["604800", "In 7 days"],
] as const;

/** The "?" next to an option: what it means, when to change it, an example. */
function Help({ about, children }: { about: string; children: ReactNode }) {
  return (
    <Popover
      title={about}
      align="end"
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={`Help: ${about}`}>
          <CircleHelp />
        </Button>
      }
    >
      <div className="space-y-2">{children}</div>
    </Popover>
  );
}

/** A checkbox with its "?". */
function Option({ about, help, ...choice }: { about: string; help: ReactNode; name: string; label: string; description: string; defaultChecked: boolean }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0 flex-1">
        <Choice type="checkbox" value="true" {...choice} />
      </div>
      <Help about={about}>{help}</Help>
    </div>
  );
}

function HeaderFields({ current }: { current: ProxyRoute["headers"] }) {
  const [headers, setHeaders] = useState(current);
  const change = (index: number, field: "name" | "value", text: string) =>
    setHeaders(headers.map((each, at) => (at === index ? { ...each, [field]: text } : each)));

  return (
    <FormField
      name="headerName"
      label="Extra headers for the app"
      hint={'Names have letters, numbers and dashes. Values cannot have ; { } " \' $ \\'}
      labelAction={
        <Help about="Extra headers">
          <p>A header is a line of information that goes to the app with every request.</p>
          <p>Add one when the app asks for it. Example: name X-Api-Key, value the key that the app expects.</p>
          <p>Admins can read the values here, and a backup has them as they are.</p>
        </Help>
      }
    >
      <HeaderRows headers={headers} change={change} setHeaders={setHeaders} />
    </FormField>
  );
}

interface HeaderRowsProps {
  headers: ProxyRoute["headers"];
  change: (index: number, field: "name" | "value", text: string) => void;
  setHeaders: (headers: ProxyRoute["headers"]) => void;
  /** From `FormField`: the id goes to the first field. The names of the fields are fixed. */
  id?: string;
  name?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}

function HeaderRows({ headers, change, setHeaders, id, "aria-invalid": invalid, "aria-describedby": describedBy }: HeaderRowsProps) {
  const shared = { "aria-invalid": invalid, "aria-describedby": describedBy, autoCapitalize: "none", autoComplete: "off", spellCheck: false };
  return (
    <div className="space-y-2">
      {headers.map((header, index) => (
        // The rows have no identity of their own: their text is all there is.
        <div key={index} className="flex items-center gap-2">
          <Input {...shared} id={index === 0 ? id : undefined} name="headerName" aria-label={`Name of header ${index + 1}`} placeholder="X-Api-Key" value={header.name} onChange={(event) => change(index, "name", event.target.value)} />
          <Input {...shared} name="headerValue" aria-label={`Value of header ${index + 1}`} placeholder="value" value={header.value} onChange={(event) => change(index, "value", event.target.value)} />
          <Button variant="ghost" size="icon-sm" aria-label={`Remove header ${index + 1}`} onClick={() => setHeaders(headers.filter((_, at) => at !== index))}>
            <X />
          </Button>
        </div>
      ))}
      {headers.length < 20 && (
        <Button variant="outline" size="sm" onClick={() => setHeaders([...headers, { name: "", value: "" }])}>
          <Plus /> Add a header
        </Button>
      )}
    </div>
  );
}

interface AdvancedFieldsProps {
  route?: ProxyRoute;
  settings: ProxySettings;
  /** With several servers, Nginx gives up sooner on one that does not take the connection. */
  severalServers: boolean;
}

/** What few apps need. Every default leaves Nginx as it is for all apps. */
export function AdvancedFields({ route, settings, severalServers }: AdvancedFieldsProps) {
  return (
    <Disclosure title="Advanced">
      <div className="space-y-4 pt-2 text-foreground">
        <FormField
          name="expires"
          label="Turn off by itself"
          labelAction={
            <Help about="Turn off by itself">
              <p>The app closes after this time, and visitors get “not found”.</p>
              <p>Use it to share something for a short while. Example: a demo for a customer, in 1 day.</p>
            </Help>
          }
        >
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
        <FormField
          name="maxUploadMb"
          label="Largest upload (MB)"
          labelAction={
            <Help about="Largest upload">
              <p>The largest file that a visitor can send to the app.</p>
              <p>Raise it when an upload fails with error 413. Example: 500 for videos.</p>
            </Help>
          }
        >
          <Input inputMode="numeric" defaultValue={route?.max_upload_mb ?? undefined} placeholder={String(settings.max_upload_mb)} />
        </FormField>
        <FormField
          name="timeout"
          label="Longest wait for the app (seconds)"
          labelAction={
            <Help about="Longest wait for the app">
              <p>How long Nginx waits while the app says nothing.</p>
              <p>Raise it when a long task ends with error 504. Example: 600 for a large report.</p>
            </Help>
          }
        >
          <Input inputMode="numeric" defaultValue={route?.timeout ?? undefined} placeholder={String(settings.timeout)} />
        </FormField>
        <FormField
          name="connectTimeout"
          label="Longest wait to connect (seconds)"
          hint="1 to 75"
          labelAction={
            <Help about="Longest wait to connect">
              <p>How long Nginx waits for the app to take the connection, not for its answer.</p>
              <p>Lower it so visitors hear sooner that an app is gone. Raise it for an app that is far away. Example: 15.</p>
              <p>Left empty: 5 seconds with several servers, else 60.</p>
            </Help>
          }
        >
          <Input inputMode="numeric" defaultValue={route?.connect_timeout ?? undefined} placeholder={severalServers ? "5" : "60"} />
        </FormField>
        <Option
          name="requestBuffering"
          defaultChecked={route?.request_buffering ?? true}
          label="Receive the whole upload first"
          description="On for most apps."
          about="Receive the whole upload first"
          help={
            <>
              <p>On: Nginx takes the whole upload, then hands it to the app.</p>
              <p>Turn it off when the app must get a file while it arrives, such as a large upload with its own progress.</p>
              <p>With several servers, a failed upload then cannot move to another server.</p>
            </>
          }
        />
        <Option
          name="buffering"
          defaultChecked={route?.buffering ?? false}
          label="Collect the answer of the app first"
          description="Off for most apps."
          about="Collect the answer of the app first"
          help={
            <>
              <p>On: Nginx takes the answer from the app quickly, and sends it on at the speed of the visitor.</p>
              <p>Turn it on for large downloads to slow visitors. Keep it off for live updates, such as a chat.</p>
            </>
          }
        />
        <HeaderFields current={route?.headers ?? []} />
      </div>
    </Disclosure>
  );
}

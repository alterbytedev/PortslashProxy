"use client";

import { useState } from "react";
import { Button, Callout, Choice, CodeBlock, CopyButton, Form, FormField, Input, Link, NativeSelect, NativeSelectOption, SubmitButton } from "@/components/ui";
import { BASE_PATH } from "@/config/base-path";
import { TUNNELS } from "@/config/tunnels";
import { useServerAction } from "@/hooks";
import { buttonVariants } from "@/lib/button-variants";
import type { ActionResult } from "@/lib/forms";
import type { ProxySettings, ServerAddress } from "@/lib/types";
import { addressSchema } from "@/lib/validation/server";

type Kind = ServerAddress["kind"];

const FIELDS: Record<Kind, { label: string; placeholder: string; hint: string }> = {
  domain: {
    label: "Domain",
    placeholder: "apps.example.com",
    hint: "First, where you manage the domain, add an A record with the public IP address of this server. Then open ports 80 and 443. The certificate is from Let's Encrypt: by going on you accept its terms.",
  },
  ip: { label: "IP address of this server", placeholder: "192.168.1.10", hint: "Browsers show a warning the first time. That is normal for an IP address, and the connection is encrypted." },
  tunnel: { label: "Address the tunnel gave you", placeholder: "https://name.example.net", hint: "Start the tunnel first, then paste its address here and test it." },
};

interface AddressFormProps {
  address: ServerAddress | null;
  settings: ProxySettings;
  ip: string;
  save: (form: FormData) => Promise<ActionResult>;
  test: (address: string) => Promise<ActionResult>;
  /** It was the address already. */
  onUnchanged: () => void;
  submitLabel: string;
}

const TRIES = 15;

/** The dashboard starts again with its new address. Then it can be opened there. It takes a few seconds. */
async function waitForDashboard(url: string, tries = TRIES): Promise<void> {
  if (tries === 0) return;
  await new Promise((resolve) => setTimeout(resolve, 1000));
  const origin = await fetch(`${BASE_PATH}/api/health`, { cache: "no-store" })
    .then((answer) => answer.json() as Promise<{ origin?: string }>)
    .then((health) => health.origin)
    .catch(() => undefined);
  if (origin !== url) await waitForDashboard(url, tries - 1);
}

/** The same in the wizard and in Settings. */
export function AddressForm({ address, settings, ip, save, test, onUnchanged, submitLabel }: AddressFormProps) {
  const [kind, setKind] = useState<Kind>(address?.kind ?? "ip");
  const [value, setValue] = useState(address ? new URL(address.url).host : ip);
  const [link, setLink] = useState<string>();
  const { run, pending } = useServerAction();

  function choose(next: Kind) {
    setKind(next);
    setValue(next === address?.kind ? new URL(address.url).host : next === "ip" ? ip : "");
  }

  if (link) {
    return (
      <Callout variant="warning">
        <p>
          Open the new address within 2 minutes to keep it. Otherwise the old one comes back by itself, so a mistake cannot lock you out.
          You sign in again there.
        </p>
        <a href={link} className={buttonVariants()}>
          Open {new URL(link).host}
        </a>
      </Callout>
    );
  }

  return (
    <Form
      schema={addressSchema}
      action={async (form) => {
        const result = await save(form);
        const made = result?.data as { url: string; link: string | null } | undefined;
        if (made?.link) {
          await waitForDashboard(made.url);
          setLink(made.link);
        } else if (made) onUnchanged();
        return result;
      }}
      className="space-y-4"
    >
      <fieldset className="space-y-2">
        <legend className="sr-only">How people reach this server</legend>
        <Choice type="radio" name="kind" value="domain" checked={kind === "domain"} onChange={() => choose("domain")} label="I have a domain" description="A name you rent, such as example.com, that points to this server." />
        {settings.https_port && (
          <Choice type="radio" name="kind" value="ip" checked={kind === "ip"} onChange={() => choose("ip")} label="Use the IP address" description="The number of this server on the network. The quickest at home or in the office." />
        )}
        <Choice type="radio" name="kind" value="tunnel" checked={kind === "tunnel"} onChange={() => choose("tunnel")} label="Use a tunnel" description="A private line from the internet to this server, through a service such as Tailscale or Cloudflare. No public IP address or open ports needed." />
      </fieldset>
      {kind === "tunnel" && <TunnelHelp port={settings.tunnel_port} />}
      <FormField
        name="address"
        label={FIELDS[kind].label}
        hint={FIELDS[kind].hint}
        labelAction={
          kind === "tunnel" && (
            <Button variant="link" size="xs" loading={pending} disabled={!value.trim()} onClick={() => run(() => test(value), "It leads to this server")}>
              Test address
            </Button>
          )
        }
      >
        <Input value={value} onChange={(event) => setValue(event.target.value)} placeholder={FIELDS[kind].placeholder} autoCapitalize="none" autoComplete="off" spellCheck={false} />
      </FormField>
      <div className="flex justify-end">
        <SubmitButton>{submitLabel}</SubmitButton>
      </div>
    </Form>
  );
}

/** One command to copy. The tunnel itself stays with whoever made it. */
function TunnelHelp({ port }: { port: number }) {
  const [name, setName] = useState(TUNNELS[0].name);
  const tunnel = TUNNELS.find((one) => one.name === name) ?? TUNNELS[0];
  const command = tunnel.command?.(port);

  return (
    <div className="space-y-3 rounded-md border border-border p-3">
      <FormField id="tunnel" label="Which tunnel" hint={`You need: ${tunnel.needs}`}>
        <NativeSelect id="tunnel" value={name} onChange={(event) => setName(event.target.value)}>
          {TUNNELS.map((one) => (
            <NativeSelectOption key={one.name} value={one.name}>
              {one.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </FormField>
      <p>
        {tunnel.steps(port)}{" "}
        <Link href={tunnel.guide} target="_blank" rel="noreferrer" className="underline underline-offset-4">
          Open its guide
        </Link>
      </p>
      {command && (
        <>
          <CodeBlock>{command}</CodeBlock>
          <CopyButton text={command} variant="outline" size="sm">
            Copy command
          </CopyButton>
        </>
      )}
    </div>
  );
}

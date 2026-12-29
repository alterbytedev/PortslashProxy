"use client";

import { useRouter } from "next/navigation";
import { Brand } from "@/components/layout/Brand";
import { AddressForm } from "@/components/dashboard/server/AddressForm";
import { AccessChoices } from "@/components/dashboard/server/AccessChoices";
import { Choice, Form, FormField, Input, Stepper, SubmitButton } from "@/components/ui";
import { createFirstAdmin, finishSetup, saveFirstAddress, testFirstAddress } from "@/lib/server/setup-actions";
import type { ProxySettings, ServerAddress } from "@/lib/types";
import { securitySchema } from "@/lib/validation/server";
import { firstAdminSchema } from "@/lib/validation/user";

const STEPS = [
  { id: "account", label: "Admin account", title: "Make your admin account", text: "You sign in with it to manage everything here." },
  { id: "address", label: "Address", title: "How do people reach this server?", text: "Your apps and this dashboard share this address. You can change it later." },
  { id: "security", label: "Security", title: "Who can open your apps?", text: "You can choose something else for every route." },
] as const;

interface SetupWizardProps {
  setupKey: string;
  step: (typeof STEPS)[number]["id"];
  address: ServerAddress | null;
  settings: ProxySettings;
  /** Of this server, as far as it is known. */
  ip: string;
}

export function SetupWizard({ setupKey, step, address, settings, ip }: SetupWizardProps) {
  const router = useRouter();
  const current = STEPS.findIndex(({ id }) => id === step);
  const goOn = () => router.push(`/setup?${new URLSearchParams({ token: setupKey, step: "security" })}`);

  return (
    <main className="flex min-h-dvh flex-col items-center bg-muted px-4 py-10">
      <div className="w-full max-w-xl space-y-5">
        <Brand href="/dashboard" />
        <Stepper steps={STEPS.map(({ label }) => ({ label }))} current={current} />
        <div className="rounded-lg border border-border bg-card p-5 sm:p-6">
          <h1 className="text-xl font-semibold tracking-tight">{STEPS[current].title}</h1>
          <p className="mt-1 mb-5 text-pretty text-muted-foreground">{STEPS[current].text}</p>
          {step === "account" && (
            <Form schema={firstAdminSchema} action={createFirstAdmin.bind(null, setupKey)} className="space-y-4">
              <FormField name="email" label="Email">
                <Input type="email" placeholder="you@example.com" autoComplete="email" />
              </FormField>
              <FormField name="newPassword" label="Password" hint="At least 8 characters">
                <Input type="password" autoComplete="new-password" />
              </FormField>
              <FormField name="confirmPassword" label="Password again">
                <Input type="password" autoComplete="new-password" />
              </FormField>
              <SubmitButton className="w-full">Continue</SubmitButton>
            </Form>
          )}
          {step === "address" && (
            <AddressForm
              address={address}
              settings={settings}
              ip={ip}
              save={saveFirstAddress.bind(null, setupKey)}
              test={testFirstAddress.bind(null, setupKey)}
              onUnchanged={goOn}
              submitLabel="Continue"
            />
          )}
          {step === "security" && (
            <Form schema={securitySchema} action={finishSetup.bind(null, setupKey)} className="space-y-4">
              <AccessChoices defaultValue={settings.access} />
              <Choice
                type="checkbox"
                name="twoFactorEnabled"
                value="true"
                defaultChecked
                label="Allow two-factor sign-in"
                description="People can add a code from an app to their password. Add yours under Settings, My account."
              />
              <SubmitButton className="w-full">Finish</SubmitButton>
            </Form>
          )}
        </div>
      </div>
    </main>
  );
}

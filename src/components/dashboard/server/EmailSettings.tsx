"use client";

import { toast } from "sonner";
import { SettingsBody, SettingsSection } from "@/components/layout/SettingsSection";
import { Button, Form, FormField, Input, PasswordInput, SubmitButton } from "@/components/ui";
import { useServerAction } from "@/hooks";
import { deleteEmailConfig, saveEmailConfig, sendTestEmail } from "@/lib/server/server-actions";
import { emailConfigSchema } from "@/lib/validation/server";

/** `saved` is null while no mail server was filled in. Never with the password. */
export function EmailSettings({ saved }: { saved: { host: string; port: number; user: string; from: string } | null }) {
  const { run, pending } = useServerAction();

  return (
    <SettingsSection title="Email" description="Optional. Lets people reset a forgotten password themselves. Without it, you give them a link.">
      <SettingsBody>
        <Form schema={emailConfigSchema} action={saveEmailConfig} onSuccess={() => toast.success("Mail server saved")} className="grid gap-4 sm:grid-cols-2">
          <FormField name="host" label="Mail server">
            <Input defaultValue={saved?.host} placeholder="smtp.example.com" autoCapitalize="none" spellCheck={false} />
          </FormField>
          <FormField name="port" label="Port">
            <Input inputMode="numeric" defaultValue={saved?.port ?? 587} />
          </FormField>
          <FormField name="user" label="Username">
            <Input defaultValue={saved?.user} autoCapitalize="none" autoComplete="off" spellCheck={false} />
          </FormField>
          <FormField name="pass" label="Password" hint={saved ? "Leave empty to keep it" : undefined}>
            <PasswordInput autoComplete="new-password" />
          </FormField>
          <FormField name="from" label="Sender" className="sm:col-span-2">
            <Input type="email" defaultValue={saved?.from} placeholder="noreply@example.com" />
          </FormField>
          <div className="flex flex-wrap justify-end gap-2 sm:col-span-2">
            {saved && (
              <>
                <Button variant="ghost" disabled={pending} onClick={() => run(deleteEmailConfig, "Mail server removed")}>
                  Remove
                </Button>
                <Button variant="outline" disabled={pending} onClick={() => run(sendTestEmail, "Test sent to you")}>
                  Send a test
                </Button>
              </>
            )}
            <SubmitButton>Save</SubmitButton>
          </div>
        </Form>
      </SettingsBody>
    </SettingsSection>
  );
}

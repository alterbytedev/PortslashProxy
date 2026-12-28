"use client";

import { toast } from "sonner";
import { SettingsBody, SettingsSection } from "@/components/layout/SettingsSection";
import { Form, FormField, Input, SubmitButton } from "@/components/ui";
import { saveDefaults } from "@/lib/server/server-actions";
import type { ProxySettings } from "@/lib/types";
import { defaultsSchema } from "@/lib/validation/server";
import { AccessChoices } from "./AccessChoices";

export function RouteDefaults({ settings }: { settings: ProxySettings }) {
  return (
    <SettingsSection title="Routes" description="What a route has when its own form says nothing else.">
      <SettingsBody>
        <Form schema={defaultsSchema} action={saveDefaults} onSuccess={() => toast.success("Saved")} className="space-y-4">
          <AccessChoices defaultValue={settings.access} />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField name="maxUploadMb" label="Largest upload (MB)">
              <Input inputMode="numeric" defaultValue={settings.max_upload_mb} />
            </FormField>
            <FormField name="timeout" label="Longest wait for an app (seconds)">
              <Input inputMode="numeric" defaultValue={settings.timeout} />
            </FormField>
          </div>
          <div className="flex justify-end">
            <SubmitButton>Save</SubmitButton>
          </div>
        </Form>
      </SettingsBody>
    </SettingsSection>
  );
}

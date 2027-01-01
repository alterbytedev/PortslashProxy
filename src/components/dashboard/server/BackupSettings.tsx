"use client";

import { toast } from "sonner";
import { SettingsBody, SettingsRow, SettingsSection } from "@/components/layout/SettingsSection";
import { Button, Form, FormField, Input, SubmitButton } from "@/components/ui";
import { useServerAction } from "@/hooks";
import { exportRoutes, importRoutes } from "@/lib/server/server-actions";
import { backupSchema } from "@/lib/validation/server";

function download(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `portslash-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export function BackupSettings() {
  const { run, pending } = useServerAction();

  return (
    <SettingsSection title="Backup" description="All routes in one file. Accounts are not in it.">
      <SettingsRow title="Download" description="Keep the file to yourself: it has the passwords of routes, scrambled, and extra headers as they are.">
        <Button
          variant="outline"
          loading={pending}
          onClick={() =>
            run(async () => {
              const result = await exportRoutes();
              if (result?.data) download(result.data);
              return result;
            })
          }
        >
          Download
        </Button>
      </SettingsRow>
      <SettingsBody>
        <Form
          schema={backupSchema}
          action={async (form) => {
            const result = await importRoutes(form);
            if (result?.success) for (const warning of (result.data ?? []) as string[]) toast.warning(warning, { duration: 15_000 });
            return result;
          }}
          onSuccess={() => toast.success("The routes are back")}
          className="flex flex-wrap items-end gap-3"
        >
          <FormField name="file" label="Load a backup" hint="Replaces routes with the same name. Others stay." className="min-w-0 flex-1">
            <Input type="file" accept="application/json,.json" />
          </FormField>
          <SubmitButton>Load</SubmitButton>
        </Form>
      </SettingsBody>
    </SettingsSection>
  );
}

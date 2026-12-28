"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button, Choice, Form, FormField, Input, ModalActions, SidePanel, SubmitButton } from "@/components/ui";
import { useRefreshList } from "@/hooks";
import type { PasswordLink } from "@/lib/server/account-links";
import { addUser } from "@/lib/server/platform-actions";
import { addUserSchema } from "@/lib/validation/user";
import { PasswordLinkNote } from "./PasswordLinkNote";
import { USERS } from "./users";

/** "Add account" button and the panel with its form. */
export function AddUser() {
  const [open, setOpen] = useState(false);
  const [made, setMade] = useState<PasswordLink & { email: string }>();
  const refresh = useRefreshList(USERS);

  function show(next: boolean) {
    setOpen(next);
    setMade(undefined);
  }

  return (
    <>
      <Button onClick={() => show(true)}>
        <Plus />
        Add account
      </Button>
      <SidePanel open={open} onOpenChange={show} title="Add account" description="They choose their own password, with a link.">
        {made ? (
          <div className="space-y-4">
            <PasswordLinkNote made={made} email={made.email} valid="7 days" />
            <ModalActions>
              <Button onClick={() => show(false)}>Done</Button>
            </ModalActions>
          </div>
        ) : (
          <Form
            schema={addUserSchema}
            action={async (form) => {
              const result = await addUser(form);
              if (result?.data) {
                const { data } = addUserSchema.safeParse(Object.fromEntries(form));
                setMade({ ...result.data, email: data?.email ?? "" });
                void refresh();
              }
              return result;
            }}
            className="space-y-4"
          >
            <FormField name="email" label="Email">
              <Input type="email" placeholder="name@example.com" autoComplete="off" />
            </FormField>
            <fieldset className="space-y-2">
              <legend className="mb-2 font-medium">Role</legend>
              <Choice type="radio" name="role" value="visitor" defaultChecked label="Visitor" description="Opens the apps that ask to sign in. Changes nothing." />
              <Choice type="radio" name="role" value="admin" label="Admin" description="Manages routes, accounts and settings, just like you." />
            </fieldset>
            <ModalActions>
              <Button variant="outline" onClick={() => show(false)}>
                Cancel
              </Button>
              <SubmitButton>Add account</SubmitButton>
            </ModalActions>
          </Form>
        )}
      </SidePanel>
    </>
  );
}

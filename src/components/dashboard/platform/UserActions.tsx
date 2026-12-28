"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button, ConfirmDialog, Modal } from "@/components/ui";
import type { PasswordLink } from "@/lib/server/account-links";
import { deleteUser, makePasswordReset, setSuperAdmin } from "@/lib/server/platform-actions";
import { useRefreshList, useServerAction } from "@/hooks";
import { startImpersonating } from "@/lib/server/impersonation-actions";
import { PasswordLinkNote } from "./PasswordLinkNote";
import { USERS, type UserRow } from "./users";

export function ResetPasswordButton({ user }: { user: UserRow }) {
  const [made, setMade] = useState<PasswordLink>();
  const { run, pending } = useServerAction();

  return (
    <>
      <Button
        variant="outline"
        loading={pending}
        onClick={() =>
          run(async () => {
            const result = await makePasswordReset(user.id);
            if (result?.data) setMade(result.data);
            return result;
          })
        }
      >
        Reset password
      </Button>
      <Modal open={made !== undefined} onOpenChange={() => setMade(undefined)} title="Reset password" description="The current password works until they choose a new one.">
        {made && <PasswordLinkNote made={made} email={user.email} valid="one hour" />}
      </Modal>
    </>
  );
}

export function SuperAdminButton({ user, disabled }: { user: UserRow; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const refresh = useRefreshList(USERS);

  return (
    <>
      <Button variant="outline" disabled={disabled} onClick={() => setOpen(true)}>
        {user.superAdmin ? "Make visitor" : "Make admin"}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={user.superAdmin ? "Make visitor" : "Make admin"}
        description={
          user.superAdmin
            ? `${user.email} can then only open apps, and change nothing.`
            : `${user.email} can then manage routes, accounts and settings, just like you.`
        }
        confirmLabel={user.superAdmin ? "Make visitor" : "Make admin"}
        onConfirm={async () => {
          const result = await setSuperAdmin(user.id, !user.superAdmin);
          if (result?.error) return result;
          toast.success(user.superAdmin ? "Now a visitor" : "Now an admin");
          await refresh();
        }}
      />
    </>
  );
}

export function DeleteUserButton({
  user,
  disabled,
  onDeleted,
}: {
  user: UserRow;
  disabled: boolean;
  onDeleted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const refresh = useRefreshList(USERS);

  const handleConfirm = async () => {
    const result = await deleteUser(user.id);
    if (result?.error) return result;
    toast.success("Account removed");
    await refresh();
    onDeleted();
  };

  return (
    <>
      <Button variant="destructive" disabled={disabled} onClick={() => setOpen(true)}>
        Remove account
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Remove account"
        description={`Remove ${user.email}? This cannot be undone.`}
        confirmLabel="Remove"
        variant="destructive"
        onConfirm={handleConfirm}
      />
    </>
  );
}

/** Looks at the site as this person. Shown only for people who are not admins; see impersonation.ts */
export function LookAsButton({ user }: { user: UserRow }) {
  const { run, pending } = useServerAction();
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() => run(() => startImpersonating(user.id))}
    >
      Look as {user.name}
    </Button>
  );
}

"use client";

import { DescriptionList, DetailPanel, Status } from "@/components/ui";
import { getRoleName } from "@/lib/rbac";
import { formatDate } from "@/lib/utils";
import { DeleteUserButton, LookAsButton, SuperAdminButton, ResetPasswordButton } from "./UserActions";
import type { UserRow } from "./users";

export function UserStatus({ verified }: { verified: boolean }) {
  return verified ? (
    <Status tone="success">Verified</Status>
  ) : (
    <Status tone="warning">Pending</Status>
  );
}

interface UserDetailsProps {
  user: UserRow;
  currentUserId: string;
  onClose: () => void;
}

export function UserDetails({ user, currentUserId, onClose }: UserDetailsProps) {
  // The server checks the same rule. This only explains it.
  const isCurrentUser = user.id === currentUserId;

  return (
    <DetailPanel title={user.name} description={user.email} onClose={onClose}>
      <DescriptionList
        items={[
          { label: "Email status", value: <UserStatus verified={user.emailVerified} /> },
          { label: "Role", value: getRoleName(user) },
          { label: "Created", value: formatDate(user.createdAt) },
          { label: "Updated", value: formatDate(user.updatedAt) },
        ]}
      />
      <p className="text-muted-foreground">
        {isCurrentUser
          ? "This is you. Another admin can change or remove your account."
          : user.superAdmin
            ? "Manages routes, accounts and settings."
            : "Opens the apps that ask to sign in."}
      </p>
      <div className="flex flex-wrap gap-2">
        {!isCurrentUser && !user.superAdmin && <LookAsButton user={user} />}
        <ResetPasswordButton user={user} />
        <SuperAdminButton user={user} disabled={isCurrentUser} />
        <DeleteUserButton user={user} disabled={isCurrentUser} onDeleted={onClose} />
      </div>
    </DetailPanel>
  );
}

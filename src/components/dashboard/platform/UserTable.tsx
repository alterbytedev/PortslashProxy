"use client";

import { useState } from "react";
import { ServerTable, type DataTableColumn } from "@/components/ui";
import { useServerTable } from "@/hooks";
import { formatDate } from "@/lib/utils";
import { getRoleName } from "@/lib/rbac";
import { UserDetails, UserStatus } from "./UserDetails";
import { USERS, type UserRow } from "./users";

const COLUMNS: DataTableColumn<UserRow>[] = [
  {
    key: "name",
    header: "Name",
    mobile: "title",
    sortable: true,
    cell: (user) => user.name,
  },
  {
    key: "email",
    header: "Email",
    className: "text-muted-foreground",
    mobile: "subtitle",
    sortable: true,
    cell: (user) => user.email,
  },
  {
    key: "role",
    header: "Role",
    mobile: "end",
    cell: getRoleName,
  },
  {
    key: "status",
    header: "Email status",
    mobile: "end-subtitle",
    cell: (user) => <UserStatus verified={user.emailVerified} />,
  },
  {
    key: "createdAt",
    header: "Created",
    mobile: "hidden",
    sortable: true,
    cell: (user) => formatDate(user.createdAt),
  },
];

const FILTERS = [
  {
    key: "role",
    label: "Role",
    options: [
      { value: "admin", label: "Admin" },
      { value: "visitor", label: "Visitor" },
    ],
  },
  {
    key: "status",
    label: "Status",
    options: [
      { value: "verified", label: "Verified" },
      { value: "pending", label: "Pending" },
    ],
  },
];

export function UserTable({ currentUserId }: { currentUserId: string }) {
  const list = useServerTable<UserRow>(USERS, { sort: { key: "email", descending: false } });
  const [opened, setOpened] = useState<UserRow>();
  // Fresh after a change. Someone who is on another page by now stays open.
  const selected = opened && (list.visibleRows.find((user) => user.id === opened.id) ?? opened);

  return (
    <div className="flex items-start gap-5">
      <ServerTable
        list={list}
        className="flex-1"
        columns={COLUMNS}
        getRowId={(user) => user.id}
        emptyMessage="No accounts yet."
        hasSearch
        searchPlaceholder="Search name or email"
        filters={FILTERS}
        onRowSelect={(user) => setOpened(user)}
        selectedId={selected?.id}
      />
      {selected && (
        <UserDetails
          key={selected.id}
          user={selected}
          currentUserId={currentUserId}
          onClose={() => setOpened(undefined)}
        />
      )}
    </div>
  );
}

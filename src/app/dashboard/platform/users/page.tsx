import type { Metadata } from "next";
import { AddUser } from "@/components/dashboard/platform/AddUser";
import { UserTable } from "@/components/dashboard/platform/UserTable";
import { Page } from "@/components/layout/Page";
import { requirePageAccess } from "@/lib/server/auth";

export const metadata: Metadata = { title: "Accounts" };

export default async function UsersPage() {
  const user = await requirePageAccess("/dashboard/platform/users");

  return (
    <Page
      width="full"
      title="Accounts"
      description="Admins manage everything here. Visitors open the apps that ask to sign in."
      actions={<AddUser />}
    >
      <UserTable currentUserId={user.id} />
    </Page>
  );
}

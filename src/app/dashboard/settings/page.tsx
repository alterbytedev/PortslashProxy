import type { Metadata } from "next";
import { ChangePassword } from "@/components/dashboard/ChangePassword";
import { PushSettings } from "@/components/dashboard/PushSettings";
import { SecuritySettings } from "@/components/dashboard/SecuritySettings";
import { UserStatus } from "@/components/dashboard/platform/UserDetails";
import { Page } from "@/components/layout/Page";
import { SettingsSection } from "@/components/layout/SettingsSection";
import { DescriptionList } from "@/components/ui/description-list";
import { getRoleName } from "@/lib/rbac";
import { isImpersonated, requirePageAccess } from "@/lib/server/auth";
import { getPushPublicKey } from "@/lib/server/services/push.service";
import { isPasskeyAllowed, isTwoFactorAllowed } from "@/lib/server/site-config";

export const metadata: Metadata = { title: "My account" };

export default async function SettingsPage() {
  const user = await requirePageAccess("/dashboard/settings");
  const [twoFactorAllowed, passkeyAllowed, impersonated] = await Promise.all([
    isTwoFactorAllowed(),
    isPasskeyAllowed(),
    isImpersonated(),
  ]);
  // Not for someone who looks as another person: their device must not get that person's news.
  const pushKey = impersonated ? null : getPushPublicKey();

  return (
    <Page
      title="My account"
      description="Your profile and how you sign in."
    >
      <SettingsSection title="Profile" description="Who you are here and what you can do.">
        <DescriptionList
          isFramed
          items={[
            { label: "Email", value: user.email },
            {
              label: "Email status",
              value: <UserStatus verified={user.emailVerified} />,
            },
            { label: "Role", value: getRoleName(user) },
          ]}
        />
      </SettingsSection>
      {pushKey && <PushSettings publicKey={pushKey} />}
      <ChangePassword />
      <SecuritySettings twoFactorAllowed={twoFactorAllowed || user.superAdmin} passkeyAllowed={passkeyAllowed} hasTwoFactor={user.twoFactorEnabled} />
    </Page>
  );
}

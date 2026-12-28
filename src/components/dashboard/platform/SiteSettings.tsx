"use client";

import { useOptimistic } from "react";
import { SettingsRow, SettingsSection } from "@/components/layout/SettingsSection";
import { Status, Switch } from "@/components/ui";
import { useServerAction } from "@/hooks";
import { updateSiteConfig } from "@/lib/server/platform-actions";
import type { SiteConfig } from "@/lib/types";

/** Add a row here to show another on/off setting. */
const SETTINGS = [
  {
    field: "twoFactorEnabled",
    title: "Two-factor sign-in",
    description: "People can add an app code after their password. Off: only admins can add one; those who have one keep it.",
    on: "Allowed",
    off: "Off",
  },
  {
    field: "passkeyEnabled",
    title: "Passkeys",
    description: "People can add a passkey and sign in with it, without a password. Does not work with an IP address.",
    on: "Allowed",
    off: "Off",
  },
  {
    field: "forgotPasswordEnabled",
    title: "Password reset by email",
    description: "People can ask for a reset link on the sign-in page. Needs a mail server.",
    on: "Enabled",
    off: "Disabled",
  },
  {
    field: "signupEnabled",
    title: "Public sign-up",
    description: "Anyone can make an account, and then open every app that asks to sign in. Needs a mail server, to confirm addresses.",
    on: "Open",
    off: "Closed",
  },
] as const;

type Values = Pick<SiteConfig, (typeof SETTINGS)[number]["field"]>;

export function SiteSettings({ siteConfig }: { siteConfig: Values }) {
  const [values, setValues] = useOptimistic<Values>(siteConfig);
  const { run, pending } = useServerAction();

  function save(change: Partial<Values>) {
    run(() => {
      const next = { ...values, ...change };
      setValues(next);
      const formData = new FormData();
      for (const { field } of SETTINGS) formData.set(field, String(next[field]));
      return updateSiteConfig(formData);
    }, "Saved");
  }

  return (
    <SettingsSection title="Signing in" description="For this dashboard, and for apps that ask to sign in.">
      {SETTINGS.map(({ field, title, description, on, off }) => (
        <SettingsRow key={field} title={title} description={description}>
          <span className="max-sm:hidden">
            <Status tone={values[field] ? "success" : "neutral"}>{values[field] ? on : off}</Status>
          </span>
          <Switch aria-label={title} checked={values[field]} onCheckedChange={(checked) => save({ [field]: checked })} disabled={pending} />
        </SettingsRow>
      ))}
    </SettingsSection>
  );
}

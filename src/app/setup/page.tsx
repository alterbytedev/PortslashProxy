import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AuthPageLayout } from "@/components/auth/auth-page-layout";
import { SetupWizard } from "@/components/setup/SetupWizard";
import { InlineCode } from "@/components/ui";
import { countAdmins } from "@/lib/server/admin-account";
import { getAuthUser } from "@/lib/server/auth";
import { isSetupOpen, listRoutes } from "@/lib/server/services/proxy.service";

export const metadata: Metadata = { title: "Setup", robots: { index: false }, referrer: "no-referrer" };

/** Three steps, once. Everything in it can be changed later under Settings. */
export default async function SetupPage({ searchParams }: { searchParams: Promise<{ token?: string; step?: string }> }) {
  const { token = "", step } = await searchParams;
  if (!token || !(await isSetupOpen(token))) {
    if ((await getAuthUser())?.superAdmin) redirect("/dashboard/platform/server");
    return (
      <AuthPageLayout title="This link does not open the setup" description="The setup was finished, or this is an old link." footer={null}>
        <p>
          For a new link, run <InlineCode>sudo portslash wizard-link</InlineCode> on the server.
        </p>
      </AuthPageLayout>
    );
  }
  const [admins, { address, settings }, headerList] = await Promise.all([countAdmins(), listRoutes(), headers()]);
  const host = headerList.get("host")?.replace(/:\d+$/, "") ?? "";

  return (
    <SetupWizard
      setupKey={token}
      step={admins === 0 ? "account" : step === "security" ? "security" : "address"}
      address={address}
      settings={settings}
      // The address that works for this browser says more than what the server knows about itself.
      ip={/^[\d.]+$|^\[/.test(host) && host !== "127.0.0.1" ? host : address?.kind === "ip" ? new URL(address.url).hostname : ""}
    />
  );
}

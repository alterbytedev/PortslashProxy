"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { SettingsBody, SettingsSection } from "@/components/layout/SettingsSection";
import { saveAddress, testAddress } from "@/lib/server/server-actions";
import type { ProxySettings, ServerAddress } from "@/lib/types";
import { AddressForm } from "./AddressForm";

/** What `/confirm-address` found out. */
const NEWS: Record<string, () => unknown> = {
  kept: () => toast.success("This is your address now. Passkeys belong to an address: add yours again.", { duration: 10_000 }),
  expired: () => toast.error("That was too late, so the old address is back. Save the new one again."),
};

export function AddressSettings({ address, settings, ip }: { address: ServerAddress | null; settings: ProxySettings; ip: string }) {
  const news = useSearchParams().get("address");
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!news) return;
    NEWS[news]?.();
    router.replace(pathname);
  }, [news, router, pathname]);

  return (
    <SettingsSection title="Main address" description="Where people find this dashboard, and every app on the shared address. Your routes stay when you change it.">
      <SettingsBody>
        <AddressForm
          address={address}
          settings={settings}
          ip={ip}
          save={saveAddress}
          test={testAddress}
          onUnchanged={() => toast.info("This is the address already")}
          submitLabel="Save address"
        />
      </SettingsBody>
    </SettingsSection>
  );
}

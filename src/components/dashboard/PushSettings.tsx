"use client";

import { BASE_PATH } from "@/config/base-path";
import { useEffect, useState } from "react";
import { SettingsBody, SettingsSection } from "@/components/layout/SettingsSection";
import { Button, Callout } from "@/components/ui";
import { useServerAction } from "@/hooks/use-server-action";
import { reportBrowserError } from "@/lib/browser-errors";
import type { ActionResult } from "@/lib/forms";
import { removePushDevice, savePushDevice, sendTestPush } from "@/lib/server/push-actions";

/** "install": an iPhone or iPad gets notifications only in the app on the home screen. */
type State = "checking" | "install" | "unsupported" | "denied" | "off" | "on";

async function findSubscription() {
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** What the server keeps of a subscription of the browser. */
function toDevice(subscription: PushSubscription) {
  const { endpoint = "", keys } = subscription.toJSON();
  return { endpoint, p256dh: keys?.p256dh ?? "", auth: keys?.auth ?? "" };
}

const isSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function needsInstall() {
  // An iPad says it is a Mac, but a Mac has no touch screen.
  const isApple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return isApple && !matchMedia("(display-mode: standalone)").matches;
}

async function readState(): Promise<State> {
  if (needsInstall()) return "install";
  if (!isSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  return Notification.permission === "granted" && (await findSubscription()) ? "on" : "off";
}

/** Asks for permission, so only after a press. */
async function turnOn(publicKey: string): Promise<ActionResult> {
  if ((await Notification.requestPermission()) !== "granted") return { success: true };
  await navigator.serviceWorker.register(`${BASE_PATH}/sw.js`);
  const registration = await navigator.serviceWorker.ready;
  // One made with other keys, before they were changed, cannot be used again.
  await (await registration.pushManager.getSubscription())?.unsubscribe();
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
  const result = await savePushDevice(toDevice(subscription));
  if (result?.error) await subscription.unsubscribe();
  return result;
}

async function turnOff(): Promise<ActionResult> {
  const subscription = await findSubscription();
  if (!subscription) return { success: true };
  const result = await removePushDevice(subscription.endpoint);
  if (!result?.error) await subscription.unsubscribe();
  return result;
}

async function sendTest(): Promise<ActionResult> {
  const subscription = await findSubscription();
  return subscription ? sendTestPush(subscription.endpoint) : { error: "Turn it off and on again." };
}

/** Saves a device again that is on in the browser and that the server lost, for example after signing in again. */
export function KeepPushDevice() {
  useEffect(() => {
    if (!isSupported() || Notification.permission !== "granted") return;
    findSubscription()
      // A refusal is not shown: nobody asked for anything.
      .then((subscription) => subscription && savePushDevice(toDevice(subscription)))
      .catch(reportBrowserError);
  }, []);
  return null;
}

const EXPLANATIONS: Partial<Record<State, string>> = {
  install: "On an iPhone or iPad, first add this app to your home screen: press Share, then “Add to Home Screen”. Then open it from there and come back to this page.",
  unsupported: "This browser cannot show push notifications. Try another browser.",
  denied: "Notifications are blocked for this site. Open the site settings of your browser, at the icon next to the address, allow notifications and load this page again.",
};

export function PushSettings({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<State>("checking");
  const { run, pending } = useServerAction();
  const refresh = () => readState().then(setState);

  useEffect(() => {
    readState().then(setState).catch(reportBrowserError);
  }, []);

  /** An error of the browser itself, such as no connection to its push service. */
  const tryTo = (action: () => Promise<ActionResult>, failure: string) => () =>
    action().catch((error: unknown) => {
      reportBrowserError(error);
      return { error: failure };
    });

  return (
    <SettingsSection title="Notifications on this device" description="What appears at the bell also reaches this phone or computer, also when the app is closed.">
      <SettingsBody>
        <div className="grid gap-4">
          {EXPLANATIONS[state] ? (
            <Callout>{EXPLANATIONS[state]}</Callout>
          ) : (
            <p className="text-muted-foreground" aria-live="polite">
              {state === "checking" ? "Checking this device…" : state === "on" ? "Notifications are on for this device." : "Notifications are off for this device."}
            </p>
          )}
          {(state === "off" || state === "on") && (
            <div className="flex flex-wrap justify-end gap-2">
              {state === "on" ? (
                <>
                  <Button variant="outline" disabled={pending} onClick={() => run(tryTo(turnOff, "Could not turn off. Try again."), undefined, refresh)}>
                    Turn off
                  </Button>
                  <Button disabled={pending} onClick={() => run(tryTo(sendTest, "Could not send. Try again."), "Test sent")}>
                    Send a test
                  </Button>
                </>
              ) : (
                <Button disabled={pending} onClick={() => run(tryTo(() => turnOn(publicKey), "Could not turn on. Try again."), undefined, refresh)}>
                  Turn on
                </Button>
              )}
            </div>
          )}
        </div>
      </SettingsBody>
    </SettingsSection>
  );
}

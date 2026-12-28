import { z } from "zod";

/** The push services of the browsers. The server posts to the address of a device, so no other is taken. */
const HOSTS = ["fcm.googleapis.com", "updates.push.services.mozilla.com"];
const DOMAINS = [".push.apple.com", ".notify.windows.com"];

function isPushService(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { protocol, hostname, port, username, password } = new URL(address);
  if (protocol !== "https:" || port || username || password) return false;
  return HOSTS.includes(hostname) || DOMAINS.some((domain) => hostname.endsWith(domain));
}

export const pushEndpointSchema = z.string().max(1000).refine(isPushService, "This browser has a push service that is not supported.");

const key = z.string().max(200).regex(/^[A-Za-z0-9_-]+={0,2}$/);

/** What the browser gives after it allowed notifications. */
export const pushDeviceSchema = z.object({ endpoint: pushEndpointSchema, p256dh: key, auth: key });

export type PushDevice = z.infer<typeof pushDeviceSchema>;

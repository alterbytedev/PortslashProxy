import "server-only";

import { BASE_PATH } from "@/config/base-path";
import { SERVER_ID } from "@/lib/server/server-id";
import { RuleError } from "@/lib/server/rules";
import type { AddressForm } from "@/lib/validation/server";
import * as proxy from "./proxy.service";

const PATIENCE_MS = 10_000;

/** What the browser has to do next. `link` is null when this was the address already. */
export interface NewAddress {
  url: string;
  link: string | null;
}

/** `setupKey`: goes on in the wizard afterwards. */
export async function changeAddress(form: AddressForm, setupKey?: string): Promise<NewAddress> {
  const { url, token } = await proxy.changeAddress(form);
  if (!token) return { url, link: null };
  return { url, link: `${url}${BASE_PATH}/confirm-address?${new URLSearchParams({ token, ...(setupKey && { setup: setupKey }) })}` };
}

/** Whether the address of a tunnel leads to this server, seen from here. */
export async function testAddress(address: string): Promise<void> {
  const text = address.trim().replace(/^https:\/\//, "").replace(/\/.*$/, "");
  if (!/^[a-z0-9.-]+\.[a-z0-9-]+(:\d{1,5})?$/i.test(text)) throw new RuleError("Enter an address such as apps.example.com", "address");
  let server: unknown;
  try {
    const answer = await fetch(`https://${text}${BASE_PATH}/api/health`, { signal: AbortSignal.timeout(PATIENCE_MS), cache: "no-store", redirect: "manual" });
    server = ((await answer.json()) as { server?: unknown }).server;
  } catch {
    throw new RuleError("Nothing of portslash answers there. Is the tunnel running? A new address can take a minute.", "address");
  }
  if (server !== SERVER_ID) throw new RuleError("Another portslash answers there, not this one.", "address");
}

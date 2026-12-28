"use server";

import type { ActionResult } from "@/lib/forms";
import { pushDeviceSchema, pushEndpointSchema, type PushDevice } from "@/lib/validation/push";
import { isImpersonated, requireVerifiedAuth, type AuthUser } from "./auth";
import { checkRateLimit } from "./rate-limit";
import * as push from "./services/push.service";

const TOO_OFTEN = { error: "Too many attempts. Please try again in 15 minutes." };

/** The person, or why their devices cannot be changed now. */
async function askPerson(): Promise<{ user: AuthUser } | { error: string }> {
  const user = await requireVerifiedAuth();
  // The device of a super admin must never get the news of someone else.
  if (await isImpersonated()) return { error: "Not possible while you look at the site as someone else." };
  if (!push.isPushOn()) return { error: "Push notifications are not set up on this site." };
  return { user };
}

/** No permission: everyone may get their own news. Also called again on a visit, to save a lost device. */
export async function savePushDevice(device: PushDevice): Promise<ActionResult> {
  const person = await askPerson();
  if ("error" in person) return person;
  const parsed = pushDeviceSchema.safeParse(device);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id, sessionId } = person.user;
  // Saved already: nothing to do, and a visit does not count against the limit.
  if (await push.isDeviceSaved(id, sessionId, parsed.data)) return { success: true };
  if (!(await checkRateLimit("push", id)).allowed) return TOO_OFTEN;
  await push.saveDevice(id, sessionId, parsed.data);
  return { success: true };
}

export async function removePushDevice(endpoint: string): Promise<ActionResult> {
  const person = await askPerson();
  if ("error" in person) return person;
  const parsed = pushEndpointSchema.safeParse(endpoint);
  if (parsed.success) await push.removeDevice(person.user.id, parsed.data);
  return { success: true };
}

export async function sendTestPush(endpoint: string): Promise<ActionResult> {
  const person = await askPerson();
  if ("error" in person) return person;
  const parsed = pushEndpointSchema.safeParse(endpoint);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (!(await checkRateLimit("push", person.user.id)).allowed) return TOO_OFTEN;
  const sent = await push.sendTest(person.user.id, parsed.data);
  return sent ? { success: true } : { error: "Could not send. Turn it off and on again." };
}

import "server-only";

import { readOwnMessage, type Webhook } from "@/lib/server/webhook-kind";
import { automation } from "./systems";

/** Who may send us messages, by the last part of the address: `/api/webhooks/automation`. */
export const webhooks: Readonly<Record<string, Webhook>> = {
  ...(automation && {
    automation: {
      read: readOwnMessage(automation.secret),
      events: {
      },
    },
  }),
};

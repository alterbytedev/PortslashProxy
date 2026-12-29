import "server-only";

import { createHmac, randomBytes } from "node:crypto";
import { z } from "zod";
import { env } from "@/config/env";
import { isSameSecret } from "./same-secret";

/**
 * Signing in on an app with an address of its own, where browsers do not send the cookie of the dashboard. The browser
 * gets a random value there, the dashboard makes a ticket for it, and the ticket becomes a cookie of that address only.
 */

/** Both start with the prefix that the proxy takes out before an app sees a request. "__Host-": for one address, over https. */
export const STATE_COOKIE = "__Host-portslash.state";
export const APP_COOKIE = "__Host-portslash.app";
export const COOKIE_RULES = { httpOnly: true, secure: true, sameSite: "lax", path: "/" } as const;

const TICKET_SECONDS = 60;

const ticketSchema = z.object({ session: z.string(), host: z.string(), state: z.string(), to: z.string(), until: z.number() });
const passSchema = z.object({ session: z.string(), host: z.string() });

/** `kind` keeps a ticket from being used as a cookie, and the other way round. */
function seal(kind: "ticket" | "pass", value: object): string {
  const text = Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${text}.${sign(kind, text)}`;
}

const sign = (kind: string, text: string) => createHmac("sha256", env.BETTER_AUTH_SECRET).update(`app-${kind}:${text}`).digest("base64url");

function unseal<T>(kind: "ticket" | "pass", sealed: string | undefined, schema: z.ZodType<T>): T | null {
  const [text = "", signature = ""] = (sealed ?? "").split(".");
  if (!isSameSecret(signature, sign(kind, text))) return null;
  return schema.parse(JSON.parse(Buffer.from(text, "base64url").toString()));
}

export const makeState = () => randomBytes(24).toString("base64url");

/** One slash in front: with two, the browser would read the name of another site. */
export const asPath = (path: string) => `/${path.replace(/^[/\\]+/, "")}`;

export function makeTicket(ticket: { session: string; host: string; state: string; to: string }): string {
  return seal("ticket", { ...ticket, to: asPath(ticket.to), until: Date.now() + TICKET_SECONDS * 1000 });
}

/** Only for the address and the browser it was made for. */
export function readTicket(sealed: string | undefined, host: string, state: string | undefined) {
  const ticket = unseal("ticket", sealed, ticketSchema);
  return ticket && ticket.until > Date.now() && ticket.host === host && state && isSameSecret(state, ticket.state) ? ticket : null;
}

export function makePass(session: string, host: string): string {
  return seal("pass", { session, host });
}

/** The session on the dashboard that this cookie stands for. */
export function readPass(sealed: string | undefined, host: string): string | null {
  const pass = unseal("pass", sealed, passSchema);
  return pass && pass.host === host ? pass.session : null;
}

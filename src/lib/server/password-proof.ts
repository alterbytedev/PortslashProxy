import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { env } from "@/config/env";
import { PROOF_HEADER } from "@/lib/password-proof";

/** The browser asks for the password again after this. */
const MINUTES = 15;

function sign(sessionId: string, until: string): string {
  return createHmac("sha256", env.BETTER_AUTH_SECRET).update(`password-proof:${sessionId}:${until}`).digest("base64url");
}

/** For someone who just gave their password. Only good for this session, and never put in a cookie: every app gets those sent along. */
export function makeProof(sessionId: string): string {
  const until = String(Date.now() + MINUTES * 60_000);
  return `${until}.${sign(sessionId, until)}`;
}

/** Whether this request comes from a dashboard tab in which the password was given. */
export async function hasProof(sessionId: string): Promise<boolean> {
  const [until = "", signature = ""] = ((await headers()).get(PROOF_HEADER) ?? "").split(".");
  const expected = Buffer.from(sign(sessionId, until));
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected) && Number(until) > Date.now();
}

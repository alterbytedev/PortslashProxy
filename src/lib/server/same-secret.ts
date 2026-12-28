import "server-only";

import { timingSafeEqual } from "node:crypto";

/** Takes the same time for every wrong value, so nobody can guess it letter by letter. */
export function isSameSecret(given: string, expected: string): boolean {
  const [a, b] = [Buffer.from(given), Buffer.from(expected)];
  return a.length === b.length && timingSafeEqual(a, b);
}

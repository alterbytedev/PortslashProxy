/**
 * Stand-ins that several tests need, each with everything the real module gives: a new import of the app
 * then changes this file only. `vi.mock(path, async () => (await import("./mocks")).rateLimitMock())`
 */
import { vi } from "vitest";

/** Allows everything, unless a test says otherwise. */
export const rateLimitMock = <T extends object>(own?: T) => ({
  checkRateLimit: async () => ({ allowed: true }),
  checkAuthRateLimit: async () => ({}),
  checkApiRateLimit: async () => ({}),
  deleteExpiredRateLimits: async () => 0,
  getClientIdentifier: () => "203.0.113.7",
  ...own,
});

/** Writes nothing. Give `logSecurity` to see what would be written. */
export const securityLogMock = <T extends object>(own?: T) => ({ logSecurity: vi.fn(), ...own });

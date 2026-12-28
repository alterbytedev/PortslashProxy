import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { log } = vi.hoisted(() => ({ log: vi.fn() }));
vi.mock("@/lib/server/services/security-log.service", async () => (await import("./mocks")).securityLogMock({ logSecurity: log }));
vi.mock("@/lib/server/rate-limit", async () => (await import("./mocks")).rateLimitMock());

import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { twoFactor } from "better-auth/plugins/two-factor";
import { securityEvents } from "@/lib/server/security-events";

const db: Record<string, Record<string, unknown>[]> = { user: [], session: [], account: [], verification: [], twoFactor: [] };
const auth = betterAuth({
  baseURL: "http://localhost:3000",
  secret: "only-for-this-test-and-long-enough-32",
  database: memoryAdapter(db),
  emailAndPassword: { enabled: true },
  rateLimit: { enabled: false },
  plugins: [twoFactor(), securityEvents()],
});
const body = { email: "ana@example.com", password: "a-long-password" };
const written = () => log.mock.calls.map(([action, who]) => [action, who.email]);

describe("security log", () => {
  beforeEach(async () => {
    for (const table of Object.values(db)) table.length = 0;
    await auth.api.signUpEmail({ body: { name: "Ana", ...body } });
    log.mockClear();
  });

  it("writes a sign-in that worked and one that did not", async () => {
    await auth.api.signInEmail({ body });
    await auth.api.signInEmail({ body: { ...body, password: "wrong-password" } }).catch(() => {});
    expect(written()).toEqual([
      ["sign-in", body.email],
      ["sign-in.failed", body.email],
    ]);
    expect(log.mock.calls[0][2]).toEqual({ detail: undefined, ip: "203.0.113.7" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("password-");
  });

  it("does not call a password that still needs a code a sign-in", async () => {
    db.user[0].twoFactorEnabled = true;
    await auth.api.signInEmail({ body });
    expect(written()).toEqual([]);
  });
});

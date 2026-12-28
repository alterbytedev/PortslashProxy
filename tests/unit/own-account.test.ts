import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { twoFactor } from "better-auth/plugins/two-factor";
import { ownAccount } from "@/lib/server/own-account";

const BASE = "http://localhost:3000";
const PASSWORD = "a-long-password";
const EMAIL = "ana@example.com";

let db: Record<string, Record<string, unknown>[]>;
let link: string;
let auth: { handler: (request: Request) => Promise<Response> };

/** One browser with its own cookies. */
function browser() {
  const jar = new Map<string, string>();
  return async (url: string, body?: object) => {
    const response = await auth.handler(
      new Request(url.startsWith("http") ? url : `${BASE}/api/auth${url}`, {
        method: body ? "POST" : "GET",
        headers: { "Content-Type": "application/json", Origin: BASE, Cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; ") },
        body: body && JSON.stringify(body),
      })
    );
    for (const line of response.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(line)!;
      jar.set(name, value);
    }
    return response;
  };
}

beforeEach(() => {
  db = { user: [], session: [], account: [], verification: [], twoFactor: [] };
  auth = betterAuth({
    baseURL: BASE,
    secret: "only-for-this-test-and-long-enough-32",
    database: memoryAdapter(db),
    emailAndPassword: { enabled: true },
    emailVerification: { sendOnSignUp: true, sendVerificationEmail: async ({ url }) => void (link = url) },
    rateLimit: { enabled: false },
    plugins: [ownAccount(), twoFactor()],
  });
});

const signUp = (call: ReturnType<typeof browser>) => call("/sign-up/email", { name: "Ana", email: EMAIL, password: PASSWORD });

describe("an account belongs to who reads its email and knows its password", () => {
  it("is not verified by a click of someone who did not make it", async () => {
    await signUp(browser()); // Someone else, with the address of Ana.
    const response = await browser()(link); // Ana clicks the link in the email.
    expect(response.headers.get("location")).toBe("http://localhost:3000/portslash/login?verify=first");
    expect(db.user[0].emailVerified).toBe(false);
  });

  it("is verified by the browser that is signed in to it", async () => {
    const mine = browser();
    await signUp(mine);
    await mine(link);
    expect(db.user[0].emailVerified).toBe(true);
  });

  it("gets no other way to sign in before it is verified", async () => {
    const mine = browser();
    await signUp(mine);
    expect((await mine("/two-factor/enable", { password: PASSWORD })).status).toBe(403);
  });
});

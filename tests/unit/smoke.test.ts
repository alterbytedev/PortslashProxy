import { describe, expect, it } from "vitest";
import { CHECKS, smoke } from "../../scripts/smoke.mjs";

/** A site that does what it should. */
async function good(url: URL) {
  const headers = new Headers({ "content-security-policy": "x", "x-frame-options": "DENY", "x-content-type-options": "nosniff" });
  if (url.pathname === "/portslash/dashboard") headers.set("location", "/portslash/login");
  if (url.pathname === "/portslash/api/auth/verify-email") headers.set("location", "/portslash/login?verify=first");
  return new Response(null, { status: url.pathname === "/portslash/api/tasks" ? 403 : 200, headers });
}

describe("npm run smoke", () => {
  it("passes a site that does what it should", async () => {
    const results = await smoke("https://app.example.com", good);
    expect(results.filter(({ ok }) => !ok)).toEqual([]);
    expect(results).toHaveLength(CHECKS.length);
  });

  it("says what it saw on a site that is open or down", async () => {
    const open = await smoke("https://app.example.com", async () => new Response(null, { status: 200 }));
    expect(open.filter(({ ok }) => !ok).map(({ name }) => name)).toContain("The API refuses another website");
    const down = await smoke("https://app.example.com", async () => Promise.reject(new Error("no answer")));
    expect(down.every(({ ok, seen }) => !ok && seen === "no answer")).toBe(true);
  });
});

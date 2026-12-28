/**
 * A look at a site that is running, without signing in and without changing anything:
 * `npm run smoke https://app.example.com`. Run it after a deployment, see docs/ai/release.md.
 */
import { pathToFileURL } from "node:url";

/** The same as in src/config/base-path.ts */
const BASE_PATH = "/portslash";

/** Each check says what it wants to see, and gives what it saw when that is something else. */
export const CHECKS = [
  ["The app answers", "/api/health", {}, (r) => r.status === 200 || r.status],
  ["The sign-in page opens", "/login", {}, (r) => r.status === 200 || r.status],
  ["The dashboard asks to sign in", "/dashboard", {}, (r) => (r.headers.get("location") ?? "").includes("/login") || r.status],
  [
    "The API refuses another website",
    "/api/tasks",
    { method: "POST", headers: { Origin: "https://example.org", "Content-Type": "application/json" }, body: "{}" },
    (r) => r.status === 403 || r.status,
  ],
  [
    "An email is not verified by a stranger",
    "/api/auth/verify-email?token=x",
    {},
    (r) => (r.headers.get("location") ?? "").includes("verify=first") || r.status,
  ],
  [
    "The security headers are there",
    "/login",
    {},
    (r) => {
      const missing = ["content-security-policy", "x-frame-options", "x-content-type-options"].filter((name) => !r.headers.has(name));
      return missing.length === 0 || `missing ${missing.join(", ")}`;
    },
  ],
];

/** @param {string} address @param {(url: URL, options?: RequestInit) => Promise<Response>} [request] */
export async function smoke(address, request = fetch) {
  const results = [];
  for (const [name, path, options, check] of CHECKS) {
    let seen;
    try {
      seen = check(await request(new URL(BASE_PATH + path, address), { ...options, redirect: "manual", signal: AbortSignal.timeout(30_000) }));
    } catch (error) {
      seen = error instanceof Error ? error.message : String(error);
    }
    results.push({ name, ok: seen === true, seen });
  }
  return results;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const address = process.argv[2];
  if (!address || !URL.canParse(address)) {
    console.error("Give the address of the site: npm run smoke https://app.example.com");
    process.exit(1);
  }
  const results = await smoke(address);
  for (const { name, ok, seen } of results) console.log(ok ? `✓ ${name}` : `✗ ${name}: ${seen}`);
  process.exit(results.every(({ ok }) => ok) ? 0 : 1);
}

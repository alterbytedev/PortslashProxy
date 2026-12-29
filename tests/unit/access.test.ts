import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * What nobody may forget: every action and route asks who it is, and every table
 * says whose rows it has. The rules are in docs/ai/backend.md. Never add an exception
 * to get past one: fix the code, or ask.
 */
const read = (pattern: string) =>
  globSync(pattern)
    .map((path) => path.replaceAll("\\", "/"))
    .filter((path) => !path.startsWith("src/generated/"))
    .map((path) => ({ path, source: readFileSync(path, "utf8") }));

const code = read("src/**/*.{ts,tsx}");

describe("server actions", () => {
  /** For people who are not signed in yet. */
  // `withSetupKey` protects the wizard: nobody has an account then.
  const open = ["src/lib/server/auth-actions.ts", "src/lib/server/setup-actions.ts", "src/lib/i18n/actions.ts"];
  const files = code.filter(({ path, source }) => /^["']use server["']/m.test(source) && !open.includes(path));
  const guard = /\b(withActionPermission|require\w+)\(/;
  const actions = files.flatMap(({ path, source }) => {
    const parts = source
      .split(/^(?=(?:export )?(?:async function|function|const) )/m)
      .slice(1)
      .map((body) => ({ body, name: /(?:function|const) (\w+)/.exec(body)![1] }));
    // A helper of this file that asks is as good, such as `changePeople` for several actions.
    const helpers = parts.filter(({ body }) => !body.startsWith("export ") && guard.test(body)).map(({ name }) => name);
    const isGuarded = (body: string) => guard.test(body) || helpers.some((name) => new RegExp(`\\b${name}\\(`).test(body));
    return parts.filter(({ body }) => body.startsWith("export ")).map(({ name, body }) => ({ name: `${path} ${name}`, isGuarded: isGuarded(body) }));
  });

  it("are found", () => expect(actions.length).toBeGreaterThan(5));

  it("all check who asks", () => {
    const unguarded = actions.filter(({ isGuarded }) => !isGuarded);
    expect(unguarded.map(({ name }) => name), 'Start with withActionPermission(["invoice:edit"], async (user) => ...)').toEqual([]);
  });
});

describe("API routes", () => {
  /** Everyone may call these. A signature, a token or a limit protects them instead. */
  const open = [
    "src/app/api/auth/[...all]/route.ts",
    "src/app/api/errors/route.ts",
    "src/app/api/health/route.ts",
    "src/app/api/health/ready/route.ts",
    "src/app/api/openapi.json/route.ts",
    "src/app/api/analytics/vitals/route.ts",
    // The secret of the scheduler lets it in.
    "src/app/api/cron/[job]/route.ts",
    "src/app/api/sso/logout/route.ts",
    "src/app/sso/route.ts",
    // These two are the question itself: whether a visitor is signed in, for Nginx and for the visitor.
    "src/app/api/gate/route.ts",
    "src/app/open/[[...path]]/route.ts",
    // The same for an app with an address of its own. A signed ticket and cookie let people in.
    "src/app/api/app/gate/route.ts",
    "src/app/api/app/start/[[...path]]/route.ts",
    "src/app/api/app/enter/route.ts",
    "src/app/open-app/route.ts",
    // The token of the changed address lets it in, and all it can do is keep that address.
    "src/app/confirm-address/route.ts",
  ];

  it("all check who asks", () => {
    const unguarded = code
      .filter(({ path }) => path.endsWith("/route.ts") && !open.includes(path))
      .flatMap(({ path, source }) =>
        [...source.matchAll(/export (?:async function|const) (GET|POST|PUT|PATCH|DELETE)\b([\s\S]{0,80})/g)]
          .filter(([, , start]) => !/^ = with(AuthUser|Permission)\w*\(/.test(start))
          .map(([, method]) => `${method} ${path}`)
      );
    expect(unguarded, 'Write export const GET = withPermissionAndRateLimit(["invoice:read"], async (request, user) => ...)').toEqual([]);
  });
});

describe("setup actions", () => {
  it("all ask for the key of the wizard", () => {
    const { source } = code.find(({ path }) => path === "src/lib/server/setup-actions.ts")!;
    const actions = source.split(/^(?=export async function )/m).slice(1);
    expect(actions.length).toBeGreaterThan(3);
    for (const action of actions) expect(action).toMatch(/\{\n {2}return withSetupKey\(key, /);
  });
});

describe("tables", () => {
  /** Of the server. Every other table has the rows of people. */
  const ofTheServer = ["User", "Verification", "SiteConfig", "EmailConfig", "RateLimit", "ErrorIssue", "ErrorEvent", "SecurityEvent"];

  it("say whose rows they have", () => {
    const models = [...readFileSync("prisma/schema.prisma", "utf8").matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)].map(([, name, body]) => ({ name, body }));
    const missing = models.filter(({ name, body }) => !/^\s+userId\s/m.test(body) && !ofTheServer.includes(name));
    expect(missing.map(({ name }) => name), "Add userId, see docs/ai/backend.md").toEqual([]);
  });
});

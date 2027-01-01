/**
 * Calls every function of every service with a full database. A new function fails
 * here until it has a line below, so none is forgotten.
 */
import { globSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { getSpeedDatabase } from "./database";
import { measureBest, watchDatabase } from "./database-watch";
import { CHANGE, expectWithin, READ, type Limits } from "./limits";
import { makeReport } from "./report";

/** Push is on, so the rows are read, but nothing leaves this computer. */
vi.mock("web-push", () => ({ sendNotification: async () => {}, WebPushError: class extends Error {} }));
Object.assign(process.env, { VAPID_PUBLIC_KEY: "public", VAPID_PRIVATE_KEY: "private", VAPID_SUBJECT: "mailto:speed@example.com" });

// Before the services are loaded: they connect to this address.
const watch = await watchDatabase(getSpeedDatabase());
process.env.DATABASE_URL = watch.url;
afterAll(() => watch.close());

type Service = Record<string, unknown>;
// These ask the proxy.
const services = await Promise.all(
  globSync("src/**/*.service.ts").filter((file) => !/(proxy|address|app-watch)\.service\.ts$/.test(file)).sort().map(async (file) => ({
    name: file.replaceAll("\\", "/").split("/").pop()!.replace(".service.ts", ""),
    exports: (await import(/* @vite-ignore */ resolve(file))) as Service,
  }))
);

type Arguments = (n: number) => unknown[];
const read = (args: Arguments, limits?: Partial<Limits>) => ({ args, limits: { ...READ, ...limits } });
const change = (args: Arguments, limits?: Partial<Limits>) => ({ args, limits: { ...CHANGE, ...limits } });

/** What a list asks. The rows are those of fill.sql. */
const list = { skip: 0, take: 20, order: "desc" };
const { prisma } = await import("@/lib/server/prisma");
const smtp = { host: "smtp.example.com", port: 587, user: "u", pass: "p", from: "a@example.com" };
/** `n` is another number every time, for changes that work only once on a row. */
const CALLS: Record<string, ReturnType<typeof read>> = {
  // Also clears out what is older than 90 days. Without the date, the planner expects that to be much of the table.
  "security-log.logSecurity": change(() => ["sign-in", { email: "a@example.com" }], { scans: ["SecurityEvent"] }),
  "security-log.listSecurityEvents": read(() => []),
  "security-log.listRecentSecurityEvents": read(() => []),
  "user.listAdminIds": read(() => []),
  "user.listAccountEmails": read(() => []),
  "error.recordError": change((n) => [new Error(`Broken ${String.fromCharCode(97 + n)}`), { source: "server", kind: "test" }], { scans: ["ErrorEvent"] }), // Clears out; the error log never gets large.
  "error.listErrorPage": read(() => [{ ...list, sort: "lastSeenAt", search: "person1" }], { scans: ["ErrorEvent"] }),
  "error.getErrorIssue": read(() => ["e1"]),
  "error.setErrorResolved": change(() => ["e1", true]),
  "notification.notify": change(() => [["u1", "u2"], { title: "Something happened" }]),
  "notification.findLatestTitle": read(() => [["u1", "u2"], ["Something happened"]]),
  "notification.listNotifications": read(() => ["u1"]),
  "notification.markRead": change(() => ["u1", ["n1", "n2"]]),
  "push.sendPush": read(() => [["u1", "u2"], { title: "Something happened", href: "/dashboard" }]),
  "email-config.findEmailConfig": read(() => []),
  "email-config.saveEmailConfig": change(() => [smtp]),
  "email-config.deleteEmailConfig": change(() => []),
  "health.isDatabaseReachable": read(() => []),
  "push.isPushOn": read(() => []),
  "push.getPushPublicKey": read(() => []),
  "push.isDeviceSaved": read(() => ["u1", "s20000", { endpoint: "https://fcm.googleapis.com/fcm/send/20000", p256dh: "key", auth: "key" }]),
  "push.saveDevice": change((n) => ["u1", "s20000", { endpoint: `https://fcm.googleapis.com/fcm/send/new${n}`, p256dh: "key", auth: "key" }]),
  "push.removeDevice": change((n) => ["u1", `https://fcm.googleapis.com/fcm/send/${n}`]),
  "push.sendTest": read(() => ["u1", "https://fcm.googleapis.com/fcm/send/20000"]),
  "sso.getRefusal": read(() => [{ id: "u1", email: "person1@example.com", emailVerified: true }, false]),
  "sso.getSsoSession": read(() => ["u1"]),
  "sso.endSsoSessions": change(() => [{ sub: "u5", sid: "browser" }]),
  // Totals and a search, for admins. The last admin is looked for among everyone.
  "user.listUserPage": read(() => [{ ...list, sort: "createdAt", search: "person1" }], { scans: ["User"] }),
  "user.addUser": change((n) => [`added${n}@example.com`, false]),
  "user.findUser": read(() => ["u1"]),
  "user.setSuperAdmin": change((n) => [`u${n + 1}`, true], { scans: ["User"] }),
  "user.deleteUser": change((n) => [`u${16_000 + n}`], { scans: ["User"] }),
};

const functions = services.flatMap(({ name, exports }) =>
  Object.entries(exports).flatMap(([key, value]) => (typeof value === "function" ? [{ name: `${name}.${key}`, run: value as (...args: unknown[]) => Promise<unknown> }] : []))
);

// First: the changes below empty some of them.
it("fills every table", async () => {
  const tables = await prisma.$queryRaw<{ name: string }[]>`SELECT relname AS name FROM pg_stat_user_tables WHERE n_live_tup = 0`;
  expect(tables.map(({ name }) => name), "Add rows for it to tests/speed/fill.sql").toEqual([]);
});

describe("functions of the services", () => {
  const report = makeReport(["function", "steps", "queries", "slowest ms", "reads whole table"]);

  it.each(functions)("$name", async ({ name, run }) => {
    const call = CALLS[name];
    expect(call, `Add a call of ${name} to CALLS in tests/speed/functions.speed.ts`).toBeDefined();
    let n = 0;
    const found = await measureBest(watch, () => run(...call.args(n++)));
    report(name, found.steps, found.queries, found.slowest, found.scans.join(" "));
    expectWithin(name, found, call.limits);
  });

  it("has no line for a function that is gone", () => {
    expect(Object.keys(CALLS).filter((name) => !functions.some((one) => one.name === name))).toEqual([]);
  });
});


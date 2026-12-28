import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, env, reportError, send, person, limit } = vi.hoisted(() => ({
  db: {
    notification: { createMany: vi.fn(), deleteMany: vi.fn() },
    pushSubscription: { findMany: vi.fn(), findFirst: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() },
  },
  env: {} as Record<string, string | undefined>,
  reportError: vi.fn(),
  send: vi.fn(),
  person: { isImpersonated: vi.fn() },
  limit: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/config/env", () => ({ env }));
vi.mock("@/lib/server/prisma", () => ({ prisma: db }));
vi.mock("@/lib/server/report-error", () => ({ reportError }));
vi.mock("@/lib/server/email", () => ({ sendInBackground: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({ ...person, requireVerifiedAuth: async () => ({ id: "me", sessionId: "s1" }) }));
vi.mock("@/lib/server/rate-limit", async () => (await import("./mocks")).rateLimitMock({ checkRateLimit: limit }));
vi.mock("web-push", () => {
  class WebPushError extends Error {
    constructor(readonly statusCode: number) {
      super("refused");
    }
  }
  return { sendNotification: send, WebPushError };
});

import { WebPushError } from "web-push";
import { removePushDevice, savePushDevice, sendTestPush } from "@/lib/server/push-actions";
import { notify } from "@/lib/server/services/notification.service";
import { sendPush } from "@/lib/server/services/push.service";
import { pushEndpointSchema } from "@/lib/validation/push";

const device = (id: string) => ({ id, endpoint: `https://fcm.googleapis.com/${id}`, p256dh: "key", auth: "secret" });
const refused = (status: number) => new (WebPushError as unknown as new (status: number) => Error)(status);
const message = { title: "Report is done", href: "/dashboard" };

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(env, { VAPID_PUBLIC_KEY: "public", VAPID_PRIVATE_KEY: "private", VAPID_SUBJECT: "mailto:a@example.com" });
  db.pushSubscription.findMany.mockResolvedValue([device("1")]);
  limit.mockResolvedValue({ allowed: true });
});

describe("sendPush", () => {
  it("sends only the title and the page, to devices of these people that are signed in", async () => {
    await sendPush(["a"], { ...message, text: "private" } as typeof message);
    const { where } = db.pushSubscription.findMany.mock.calls[0][0];
    expect(where.userId).toEqual({ in: ["a"] });
    expect(where.session.expiresAt.gt).toBeInstanceOf(Date);
    const [subscription, body, options] = send.mock.calls[0];
    expect(subscription).toEqual({ endpoint: device("1").endpoint, keys: { p256dh: "key", auth: "secret" } });
    expect(JSON.parse(body)).toEqual(message);
    expect(options.timeout).toBe(10_000);
  });

  it("does nothing without the keys", async () => {
    env.VAPID_PRIVATE_KEY = undefined;
    await sendPush(["a"], message);
    expect(db.pushSubscription.findMany).not.toHaveBeenCalled();
  });

  it("deletes a device that is gone, and reports other failures without its address", async () => {
    db.pushSubscription.findMany.mockResolvedValue([device("1"), device("2"), device("3"), device("4")]);
    send.mockRejectedValueOnce(refused(404)).mockRejectedValueOnce(refused(410)).mockRejectedValueOnce(refused(500));
    await sendPush(["a"], message);
    expect(db.pushSubscription.deleteMany.mock.calls).toEqual([[{ where: { id: "1" } }], [{ where: { id: "2" } }]]);
    expect(reportError.mock.calls).toEqual([[new Error("A push notification was not sent: status 500"), "push"]]);
  });

  it("never throws", async () => {
    db.pushSubscription.findMany.mockRejectedValue(new Error("no database"));
    await expect(sendPush(["a"], message)).resolves.toBeUndefined();
    expect(reportError).toHaveBeenCalledWith(expect.any(Error), "push");
  });
});

it("pushes what goes in the bell, with the title for a locked screen", async () => {
  db.pushSubscription.findMany.mockResolvedValue([device("1")]);
  await notify(["a"], { title: "kenji@example.com joined Acme", pushTitle: "Someone joined Acme", text: "x" });
  await vi.waitFor(() => expect(send).toHaveBeenCalled());
  expect(JSON.parse(send.mock.calls[0][1])).toEqual({ title: "Someone joined Acme", href: "/dashboard" });
  expect(db.notification.createMany.mock.calls[0][0].data).toEqual([{ title: "kenji@example.com joined Acme", text: "x", userId: "a" }]);
});

it("takes only the address of a push service", () => {
  const good = ["https://fcm.googleapis.com/fcm/send/a", "https://updates.push.services.mozilla.com/wpush/v2/a",
    "https://web.push.apple.com/a", "https://wns2-par02p.notify.windows.com/w/?token=a"];
  const bad = ["http://fcm.googleapis.com/a", "https://fcm.googleapis.com.evil.com/a", "https://evilpush.apple.com/a",
    "https://evil.com/?https://fcm.googleapis.com", "https://fcm.googleapis.com:8443/a", "https://u:p@fcm.googleapis.com/a",
    "https://127.0.0.1/a", "nonsense"];
  expect(good.filter((address) => !pushEndpointSchema.safeParse(address).success)).toEqual([]);
  expect(bad.filter((address) => pushEndpointSchema.safeParse(address).success)).toEqual([]);
});

describe("actions", () => {
  const mine = { endpoint: "https://fcm.googleapis.com/fcm/send/a", p256dh: "key_-1", auth: "secret" };
  beforeEach(() => db.pushSubscription.findMany.mockResolvedValue([]));

  it("saves a device with the person and their session, and moves a known one", async () => {
    expect(await savePushDevice(mine)).toEqual({ success: true });
    const { where, create, update } = db.pushSubscription.upsert.mock.calls[0][0];
    expect(where).toEqual({ endpoint: mine.endpoint });
    expect(create).toMatchObject({ ...mine, userId: "me", sessionId: "s1" });
    expect(update).toMatchObject({ userId: "me", sessionId: "s1" });
  });

  it("keeps at most 10 devices", async () => {
    db.pushSubscription.findMany.mockResolvedValue([{ id: "old" }]);
    await savePushDevice(mine);
    expect(db.pushSubscription.findMany.mock.calls[0][0]).toMatchObject({ skip: 10, orderBy: { createdAt: "desc" } });
    expect(db.pushSubscription.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ["old"] } } });
  });

  it("neither writes nor counts a device that is saved already", async () => {
    db.pushSubscription.findFirst.mockResolvedValue({ id: "1" });
    expect(await savePushDevice(mine)).toEqual({ success: true });
    expect(limit).not.toHaveBeenCalled();
    expect(db.pushSubscription.upsert).not.toHaveBeenCalled();
  });

  it("does nothing while looking at the site as someone else, without keys, or too often", async () => {
    const refuse = async () => {
      expect(await savePushDevice(mine)).toHaveProperty("error");
      expect(await sendTestPush(mine.endpoint)).toHaveProperty("error");
    };
    person.isImpersonated.mockResolvedValueOnce(true).mockResolvedValueOnce(true);
    await refuse();
    env.VAPID_PUBLIC_KEY = undefined;
    await refuse();
    env.VAPID_PUBLIC_KEY = "public";
    limit.mockResolvedValue({ allowed: false });
    await refuse();
    expect(db.pushSubscription.upsert).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("removes and tests only the person's own device", async () => {
    await removePushDevice(mine.endpoint);
    expect(db.pushSubscription.deleteMany).toHaveBeenCalledWith({ where: { endpoint: mine.endpoint, userId: "me" } });
    expect(await sendTestPush(mine.endpoint)).toHaveProperty("error");
    db.pushSubscription.findFirst.mockResolvedValue(device("1"));
    expect(await sendTestPush(mine.endpoint)).toEqual({ success: true });
    expect(db.pushSubscription.findFirst.mock.calls[0][0].where).toEqual({ endpoint: mine.endpoint, userId: "me" });
  });
});

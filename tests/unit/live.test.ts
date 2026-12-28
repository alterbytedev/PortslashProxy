import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  clients: [] as (EventEmitter & { end: () => Promise<void>; ended: boolean })[],
  refuse: false,
  reportError: vi.fn(async () => undefined),
  executeRaw: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/config/env", () => ({ env: { DATABASE_URL: "postgresql://test@localhost/test" } }));
vi.mock("@/lib/server/report-error", () => ({ reportError: state.reportError }));
vi.mock("@/lib/server/prisma", () => ({ prisma: { $executeRaw: state.executeRaw } }));
vi.mock("pg", () => ({
  Client: class extends EventEmitter {
    ended = false;
    constructor() {
      super();
      state.clients.push(this);
    }
    connect = async () => {
      if (state.refuse) throw new Error("no database");
    };
    query = async () => undefined;
    end = async () => {
      this.ended = true;
      this.emit("end");
    };
  },
}));

import { liveStream, publish } from "@/lib/server/live";

const text = (bytes?: Uint8Array) => new TextDecoder().decode(bytes);

/** What PostgreSQL does: everyone who listens gets it, whichever server sent it. */
function deliver(payload: string) {
  for (const client of state.clients) if (!client.ended) client.emit("notification", { payload });
}

async function watch(channel: string) {
  const controller = new AbortController();
  const response = liveStream(new Request("http://localhost/api/live", { signal: controller.signal }), channel);
  const reader = response.body!.getReader();
  return { controller, response, reader, first: text((await reader.read()).value) };
}

beforeEach(() => {
  state.clients.length = 0;
  state.refuse = false;
  state.reportError.mockClear();
  state.executeRaw.mockReset().mockImplementation(async (_sql: unknown, _channel: string, payload: string) => deliver(payload));
});

describe("live channels", () => {
  it("sends a message to the browsers that watch the channel, as an event", async () => {
    const { controller, response, reader, first } = await watch("room:1");
    expect(response.headers.get("Content-Type")).toContain("text/event-stream");
    expect(first).toBe(": open\n\n");
    await publish("room:1", { satisfaction: 4 });
    expect(text((await reader.read()).value)).toBe('event: message\ndata: {"satisfaction":4}\n\n');
    controller.abort();
  });

  it("gets a message that another server sent", async () => {
    const { controller, reader } = await watch("room:1");
    deliver('{"channel":"room:1","message":{"from":"another"}}');
    expect(text((await reader.read()).value)).toContain('{"from":"another"}');
    controller.abort();
  });

  it("does not send messages of another channel", async () => {
    const { controller, reader } = await watch("room:2");
    await publish("room:other", { secret: true });
    await publish("room:2", { ok: true });
    const received = text((await reader.read()).value);
    expect(received).toContain('{"ok":true}');
    expect(received).not.toContain("secret");
    controller.abort();
  });

  it("shares one connection, and closes it when the last browser leaves", async () => {
    const one = await watch("room:3");
    const two = await watch("room:4");
    expect(state.clients).toHaveLength(1);
    one.controller.abort();
    await vi.waitFor(async () => expect((await one.reader.read()).done).toBe(true));
    expect(state.clients[0].ended).toBe(false);
    two.controller.abort();
    await vi.waitFor(() => expect(state.clients[0].ended).toBe(true));
  });

  it("does not connect for a browser that left before it began", () => {
    liveStream(new Request("http://localhost/api/live", { signal: AbortSignal.abort() }), "room:5");
    expect(state.clients).toHaveLength(0);
  });

  it("closes the streams when the database is gone, so browsers connect again", async () => {
    const { reader } = await watch("room:6");
    state.clients[0].emit("error", new Error("gone"));
    expect((await reader.read()).done).toBe(true);
    const again = await watch("room:6");
    expect(state.clients).toHaveLength(2);
    again.controller.abort();
  });

  it("closes the stream and reports it when it cannot listen", async () => {
    state.refuse = true;
    const response = liveStream(new Request("http://localhost/api/live"), "room:7");
    expect((await response.body!.getReader().read()).done).toBe(true);
    expect(state.reportError).toHaveBeenCalledOnce();
  });

  it("does not fail what was saved when the message cannot be sent", async () => {
    state.executeRaw.mockRejectedValue(new Error("payload string too long"));
    await expect(publish("room:8", {})).resolves.toBeUndefined();
    expect(state.reportError).toHaveBeenCalledOnce();
  });
});

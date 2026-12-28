import "server-only";

import { EventEmitter } from "node:events";
import { Client } from "pg";
import { env } from "@/config/env";
import { normalizePgConnectionStringForPool, toDirectConnection } from "./database-url";
import { prisma } from "./prisma";
import { reportError } from "./report-error";

/**
 * Messages to the browsers that are watching a channel now. They go through PostgreSQL
 * (LISTEN/NOTIFY), so they also reach browsers that are connected to another server.
 * One connection per server listens, and only while someone watches.
 */
const POSTGRES_CHANNEL = "live";

interface Hub {
  bus: EventEmitter;
  /** Closes each open stream. */
  streams: Set<() => void>;
  listener?: Promise<Client>;
}

const saved = globalThis as typeof globalThis & { __liveHub?: Hub };
const hub: Hub = (saved.__liveHub ??= { bus: new EventEmitter().setMaxListeners(0), streams: new Set() });

function listen(): Promise<Client> {
  // LISTEN belongs to one connection, and a pooler hands that to someone else.
  const connectionString = normalizePgConnectionStringForPool(toDirectConnection(env.DATABASE_DIRECT_URL ?? env.DATABASE_URL));
  const client = new Client({ connectionString, keepAlive: true });
  const listener = client
    .connect()
    .then(() => client.query(`LISTEN ${POSTGRES_CHANNEL}`))
    .then(() => client);
  // The browsers connect again by themselves, and then read what they missed.
  const lost = () => {
    if (hub.listener !== listener) return;
    hub.listener = undefined;
    for (const close of [...hub.streams]) close();
  };
  client.on("error", lost);
  client.on("end", lost);
  client.on("notification", ({ payload }) => {
    const { channel, message } = JSON.parse(payload ?? "{}") as { channel: string; message: unknown };
    hub.bus.emit(channel, message);
  });
  return listener;
}

function stopListening() {
  const { listener } = hub;
  hub.listener = undefined;
  // It never connected: whoever waited for it has reported that.
  listener?.then((client) => client.end()).catch(() => undefined);
}

/**
 * Sends a message to everyone who watches the channel. Only the channel name says who may read it.
 * PostgreSQL takes 8000 bytes at most: send an id, not a whole row. What was saved stays saved when this fails.
 */
export async function publish(channel: string, message: unknown): Promise<void> {
  try {
    await prisma.$executeRaw`SELECT pg_notify(${POSTGRES_CHANNEL}, ${JSON.stringify({ channel, message })})`;
  } catch (error) {
    await reportError(error, "live");
  }
}

const HEARTBEAT_MS = 25_000;

/**
 * A stream of Server-Sent Events for one channel, until the browser leaves. A comment line every
 * 25 seconds keeps proxies from closing the connection.
 */
export function liveStream(request: Request, channel: string): Response {
  const encoder = new TextEncoder();
  let close = () => {};
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      if (request.signal.aborted) return controller.close();
      const onMessage = (message: unknown) => {
        controller.enqueue(encoder.encode(`event: message\ndata: ${JSON.stringify(message)}\n\n`));
      };
      let heartbeat: ReturnType<typeof setInterval> | undefined = undefined;
      close = () => {
        if (!hub.streams.delete(close)) return;
        clearInterval(heartbeat);
        hub.bus.off(channel, onMessage);
        if (hub.streams.size === 0) stopListening();
        try {
          controller.close();
        } catch {
          // Already closed by the browser's side.
        }
      };
      hub.streams.add(close);
      request.signal.addEventListener("abort", close);
      try {
        await (hub.listener ??= listen());
      } catch (error) {
        close();
        return reportError(error, "live");
      }
      if (!hub.streams.has(close)) return;
      // Only now, so that a browser that sees the stream open misses nothing.
      controller.enqueue(encoder.encode(": open\n\n"));
      hub.bus.on(channel, onMessage);
      heartbeat = setInterval(() => controller.enqueue(encoder.encode(": ping\n\n")), HEARTBEAT_MS);
    },
    cancel() {
      close();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

import { afterEach, beforeEach, expect, it, vi } from "vitest";

const queryRaw = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/prisma", () => ({ prisma: { $queryRaw: queryRaw } }));

import { GET } from "@/app/api/health/ready/route";

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("is ready while the database answers", async () => {
  queryRaw.mockResolvedValueOnce([]);
  expect((await GET()).status).toBe(200);
});

it("is not ready when the database refuses, and does not say why", async () => {
  queryRaw.mockRejectedValueOnce(new Error("password authentication failed"));
  const response = await GET();
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ status: "unavailable" });
});

it("does not wait for a database that never answers", async () => {
  queryRaw.mockReturnValueOnce(new Promise(() => undefined));
  const answer = GET();
  await vi.advanceTimersByTimeAsync(3000);
  expect((await answer).status).toBe(503);
});

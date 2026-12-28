import { existsSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import robots from "@/app/robots";
import manifest from "@/app/manifest";
import { BASE_PATH } from "@/config/base-path";

describe("search engines and install", () => {
  it("keeps everything out of search", () => {
    expect(robots().rules).toEqual({ userAgent: "*", disallow: "/" });
  });

  it("is installable as a standalone app", () => {
    const app = manifest();
    expect(app.display).toBe("standalone");
    expect(app.icons?.map(({ sizes, purpose }) => `${sizes} ${purpose ?? "any"}`)).toEqual(["192x192 any", "512x512 any", "512x512 maskable"]);
    for (const { src } of app.icons ?? []) expect(existsSync(`public${src.slice(BASE_PATH.length)}`), src).toBe(true);
  });
});

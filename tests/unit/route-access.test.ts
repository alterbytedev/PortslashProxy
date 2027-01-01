import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/server/better-auth", () => ({ auth: { api: {} } }));
vi.mock("@/lib/server/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/server/app-ticket", () => ({ readPass: vi.fn() }));

import { canOpen } from "@/lib/route-access";
import { answerGate } from "@/lib/server/gate";

const ann = { email: "Ann@example.com", verified: true, admin: false };

describe("who gets into an app that needs a sign-in", () => {
  it("lets every account in without a list, and only the list and admins with one", () => {
    expect(canOpen(ann, [])).toBe(true);
    expect(canOpen(ann, ["ann@example.com"])).toBe(true);
    expect(canOpen(ann, ["bob@example.com"])).toBe(false);
    expect(canOpen({ ...ann, admin: true }, ["bob@example.com"])).toBe(true);
  });

  it("answers 401 to sign in, 403 for no access, and 204 with who it is", () => {
    expect(answerGate(null, null).status).toBe(401);
    expect(answerGate({ ...ann, verified: false }, null).status).toBe(401);
    expect(answerGate(ann, "bob@example.com, ann@example.com").status).toBe(204);
    const refused = answerGate(ann, "bob@example.com");
    expect([refused.status, refused.headers.get("X-Portslash-User")]).toEqual([403, "Ann@example.com"]);
  });

  it("shows no address that a page could read as HTML", () => {
    expect(answerGate({ ...ann, email: "<b>@example.com" }, "bob@example.com").headers.get("X-Portslash-User")).toBe("this account");
  });
});

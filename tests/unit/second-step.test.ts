import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { env } = vi.hoisted(() => ({ env: { isDeployed: true } }));
vi.mock("@/config/env", () => ({ env }));
vi.mock("@/lib/server/tenant", () => ({ findTenant: async () => ({ role: "viewer" }) }));
vi.mock("@/lib/server/services/role.service", async () => ({ readRoleLevels: async () => (await import("@/lib/rbac")).getRoleLevels([]) }));
vi.mock("@/lib/server/site-config", () => ({ isMultiTenant: async () => true }));

import { getPermissions } from "@/lib/server/permissions";

const boss = { id: "boss", superAdmin: true, twoFactorEnabled: false };
const platform = async (user: typeof boss) => (await getPermissions(user)).filter((permission) => permission.startsWith("platform:"));

describe("a super admin needs a second step on a real site", () => {
  it("has no powers without it, only their own role and pages", async () => {
    env.isDeployed = true;
    expect(await platform(boss)).toEqual([]);
    expect(await getPermissions(boss)).toContain("app:account");
    expect(await getPermissions(boss)).toEqual(expect.arrayContaining([...(await getPermissions({ ...boss, superAdmin: false }))]));
    expect(await getPermissions(boss)).not.toContain("tenant:manage");
  });

  it("has them with it, and while developing", async () => {
    env.isDeployed = true;
    expect(await platform({ ...boss, twoFactorEnabled: true })).toContain("platform:users");
    env.isDeployed = false;
    expect(await platform(boss)).toContain("platform:users");
  });
});

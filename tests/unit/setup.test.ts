import { beforeEach, describe, expect, it, vi } from "vitest";

const { proxy, admins, signIn, saveSiteConfig } = vi.hoisted(() => ({
  proxy: { isSetupOpen: vi.fn(), changeAddress: vi.fn(), saveDefaults: vi.fn(), closeSetup: vi.fn(), confirmAddress: vi.fn() },
  admins: { countAdmins: vi.fn(), saveAdmin: vi.fn() },
  signIn: vi.fn(),
  saveSiteConfig: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
}));
vi.mock("@/lib/server/services/proxy.service", () => proxy);
vi.mock("@/lib/server/admin-account", () => admins);
vi.mock("@/lib/server/better-auth", () => ({ auth: { api: { signInEmail: signIn } } }));
vi.mock("@/lib/server/auth", () => ({ getAuthUser: async () => null }));
vi.mock("@/lib/server/site-config", () => ({ getSiteConfig: async () => ({ signupEnabled: false }), saveSiteConfig }));
vi.mock("@/lib/server/services/security-log.service", async () => (await import("./mocks")).securityLogMock());

import { NextRequest } from "next/server";
import { GET } from "@/app/confirm-address/route";
import { SERVER_ID } from "@/lib/server/server-id";
import { testAddress } from "@/lib/server/services/address.service";
import { createFirstAdmin, finishSetup, saveFirstAddress } from "@/lib/server/setup-actions";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};
const account = form({ email: "ana@example.com", newPassword: "a-password", confirmPassword: "a-password" });

beforeEach(() => {
  vi.resetAllMocks();
  proxy.isSetupOpen.mockResolvedValue(true);
  admins.countAdmins.mockResolvedValue(0);
});

describe("the wizard", () => {
  it("does nothing without its key", async () => {
    proxy.isSetupOpen.mockResolvedValue(false);
    for (const step of [createFirstAdmin("old", account), saveFirstAddress("old", form({ kind: "ip", address: "10.0.0.1" })), finishSetup("old", form({ access: "login" }))]) {
      expect(await step).toHaveProperty("error");
    }
    expect(admins.saveAdmin).not.toHaveBeenCalled();
    expect(proxy.changeAddress).not.toHaveBeenCalled();
    expect(proxy.closeSetup).not.toHaveBeenCalled();
  });

  it("makes the first admin, and never a second", async () => {
    await expect(createFirstAdmin("key", account)).rejects.toThrow("REDIRECT /setup?token=key");
    expect(admins.saveAdmin).toHaveBeenCalledWith("ana@example.com", "a-password");
    expect(signIn).toHaveBeenCalledTimes(1);
    admins.countAdmins.mockResolvedValue(1);
    expect(await createFirstAdmin("key", account)).toHaveProperty("error");
    expect(admins.saveAdmin).toHaveBeenCalledTimes(1);
  });

  it("goes on at the new address", async () => {
    proxy.changeAddress.mockResolvedValue({ url: "https://apps.example.com", token: "t" });
    expect(await saveFirstAddress("key", form({ kind: "domain", address: "apps.example.com" }))).toEqual({
      success: true,
      data: { url: "https://apps.example.com", link: "https://apps.example.com/portslash/confirm-address?token=t&setup=key" },
    });
  });

  it("closes after the last step, but not without an admin", async () => {
    const last = form({ access: "login", twoFactorEnabled: "true" });
    expect(await finishSetup("key", last)).toHaveProperty("error");
    expect(proxy.closeSetup).not.toHaveBeenCalled();
    admins.countAdmins.mockResolvedValue(1);
    await expect(finishSetup("key", last)).rejects.toThrow("REDIRECT /dashboard?setup=done");
    expect(saveSiteConfig).toHaveBeenCalledWith({ signupEnabled: false, twoFactorEnabled: true });
    expect(proxy.closeSetup).toHaveBeenCalledTimes(1);
  });
});

describe("a new address", () => {
  const open = async (query: string) => new URL((await GET(new NextRequest(`https://evil.example/confirm-address?${query}`))).headers.get("location")!);

  it("is kept by whoever opens it with the token, and only leads to this dashboard", async () => {
    proxy.confirmAddress.mockResolvedValue(true);
    expect((await open("token=t")).href).toBe("http://localhost:3000/portslash/dashboard/platform/server?address=kept");
    expect((await open("token=t&setup=key")).href).toBe("http://localhost:3000/portslash/setup?token=key&step=security");
    proxy.confirmAddress.mockResolvedValue(false);
    expect((await open("token=t")).search).toBe("?address=expired");
  });

  it("is tested: something has to answer, and it has to be this server", async () => {
    const answer = vi.spyOn(globalThis, "fetch");
    answer.mockResolvedValueOnce(Response.json({ server: SERVER_ID }));
    await expect(testAddress("https://name.example.net/")).resolves.toBeUndefined();
    expect(answer.mock.calls[0][0]).toBe("https://name.example.net/portslash/api/health");
    answer.mockResolvedValueOnce(Response.json({ server: "another" }));
    await expect(testAddress("name.example.net")).rejects.toThrow("Another portslash");
    answer.mockRejectedValueOnce(new Error("refused"));
    await expect(testAddress("name.example.net")).rejects.toThrow("Nothing of portslash");
    await expect(testAddress("localhost")).rejects.toThrow("Enter an address");
    expect(answer).toHaveBeenCalledTimes(3);
  });
});

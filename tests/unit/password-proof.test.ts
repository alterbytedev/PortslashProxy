import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
let sent = new Headers();
vi.mock("next/headers", () => ({ headers: async () => sent }));
const user = { id: "u1", sessionId: "s1", email: "admin@example.com" };
vi.mock("@/lib/server/auth", () => ({ requireVerifiedAllPermissions: async () => user, requireAnyPermission: async () => user }));

import { withActionPermission } from "@/lib/server/action-helpers";
import { hasProof, makeProof } from "@/lib/server/password-proof";
import { PROOF_HEADER } from "@/lib/password-proof";

const send = (proof?: string) => (sent = new Headers(proof ? { [PROOF_HEADER]: proof } : {}));

beforeEach(() => void send());

describe("the password before a change", () => {
  it("stops an app that sends a change with the session of an admin", async () => {
    const change = vi.fn(async () => ({ success: true }));
    expect(await withActionPermission(["platform:site"], change)).toMatchObject({ needsPassword: true });
    expect(await withActionPermission(["app:account", "platform:users"], change, { mode: "any" })).toMatchObject({ needsPassword: true });
    expect(change).not.toHaveBeenCalled();
    send(makeProof("s1"));
    expect(await withActionPermission(["platform:site"], change)).toEqual({ success: true });
  });

  it("does not ask for what changes nothing of the platform", async () => {
    expect(await withActionPermission(["app:account"], async () => "done")).toBe("done");
  });

  it("takes no proof of another session, a made up one, or an old one", async () => {
    send(makeProof("s2"));
    expect(await hasProof("s1")).toBe(false);
    const [, signature] = makeProof("s1").split(".");
    for (const wrong of ["", ".", `${Date.now() + 9e9}.${signature}`, `${Date.now() + 9e9}.`, "x.y"]) {
      send(wrong);
      expect(await hasProof("s1"), wrong).toBe(false);
    }
    send(makeProof("s1"));
    expect(await hasProof("s1")).toBe(true);
    vi.useFakeTimers({ now: Date.now() + 16 * 60_000 });
    expect(await hasProof("s1")).toBe(false);
    vi.useRealTimers();
  });
});

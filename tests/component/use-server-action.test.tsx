import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, it, vi } from "vitest";

const { toast } = vi.hoisted(() => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("sonner", () => ({ toast }));

import { useServerAction } from "@/hooks/use-server-action";
import type { ActionResult } from "@/lib/forms";
import { connectPrompt, PROOF_HEADER } from "@/lib/password-proof";

const action = vi.fn<() => Promise<ActionResult>>();

function Save() {
  const { run, pending } = useServerAction();
  return <button disabled={pending} onClick={() => run(action, "Saved")}>Save</button>;
}

async function press() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  await act(async () => createRoot(container).render(<Save />));
  await act(async () => container.querySelector("button")!.click());
  return container.querySelector("button");
}

beforeEach(() => vi.clearAllMocks());

it("says that it worked, or shows the error of the action", async () => {
  action.mockResolvedValueOnce({ success: true });
  await press();
  expect(toast.success).toHaveBeenCalledWith("Saved");
  action.mockResolvedValueOnce({ error: "Not allowed" });
  await press();
  expect(toast.error).toHaveBeenCalledWith("Not allowed");
});

it("keeps the page when the connection is lost", async () => {
  action.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  const button = await press();
  expect(button?.disabled).toBe(false);
  expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("No connection"));
});

it("asks for the password when the action needs it, and tries again with the proof", async () => {
  const send = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response());
  vi.stubGlobal("fetch", send);
  const ask = vi.fn<() => Promise<string | undefined>>().mockResolvedValueOnce(undefined).mockResolvedValueOnce("proof");
  const disconnect = connectPrompt(ask);

  action.mockResolvedValue({ error: "Enter your password first.", needsPassword: true });
  await press();
  expect(toast.error).toHaveBeenCalledWith("Nothing was changed.");

  action.mockReset().mockResolvedValueOnce({ needsPassword: true }).mockResolvedValueOnce({ success: true });
  await press();
  expect(toast.success).toHaveBeenCalledWith("Saved");

  const proofOf = (call: number) => new Headers(send.mock.calls[call][1]?.headers).get(PROOF_HEADER);
  await window.fetch("/portslash/dashboard", { method: "POST" });
  await window.fetch("/portslash/dashboard");
  await window.fetch("https://other.example/", { method: "POST" });
  expect([proofOf(0), proofOf(1), proofOf(2)]).toEqual(["proof", null, null]);
  disconnect();
  vi.unstubAllGlobals();
});

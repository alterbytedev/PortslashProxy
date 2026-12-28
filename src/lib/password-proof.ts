import type { ActionResult } from "./forms";

/**
 * Apps share their address with the dashboard, so their scripts can send requests as the admin who is signed in. What
 * they cannot do is read the memory of this tab. So the proof that the password was given stays here, and goes along as
 * a header. Never in a cookie or in storage: apps can read or use those.
 */
export const PROOF_HEADER = "x-portslash-proof";

let proof: string | undefined;
let ask: (() => Promise<string | undefined>) | undefined;

/** `PasswordPrompt` gives the way to ask. Also puts the proof on every change this tab sends to the dashboard. */
export function connectPrompt(prompt: () => Promise<string | undefined>): () => void {
  const send = window.fetch;
  ask = prompt;
  window.fetch = (input, init) => {
    if (!proof || !init?.method || init.method === "GET" || !isOurs(input)) return send(input, init);
    const headers = new Headers(init.headers);
    headers.set(PROOF_HEADER, proof);
    return send(input, { ...init, headers });
  };
  return () => {
    ask = undefined;
    window.fetch = send;
  };
}

function isOurs(input: RequestInfo | URL): boolean {
  return new URL(input instanceof Request ? input.url : input, window.location.href).origin === window.location.origin;
}

/** Runs a server action. When it needs the password, asks for it and runs the action again. */
export async function runAction(action: () => ActionResult | Promise<ActionResult>): Promise<ActionResult> {
  const result = await action();
  if (!result?.needsPassword || !ask) return result;
  proof = await ask();
  return proof ? action() : { error: "Nothing was changed." };
}

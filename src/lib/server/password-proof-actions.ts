"use server";

import { headers } from "next/headers";
import { APIError } from "better-auth";
import { fieldError, parseForm, type ActionResult } from "@/lib/forms";
import { passwordConfirmSchema } from "@/lib/validation/user";
import { requireVerifiedAuth } from "./auth";
import { auth } from "./better-auth";
import { makeProof } from "./password-proof";

/** Checks the password of who is signed in. The answer opens changes for this tab, see src/lib/password-proof.ts */
export async function confirmPassword(formData: FormData): Promise<ActionResult<string>> {
  const user = await requireVerifiedAuth();
  const parsed = parseForm(passwordConfirmSchema, formData);
  if (!parsed.success) return parsed;
  try {
    await auth.api.verifyPassword({ body: { password: parsed.data.password }, headers: await headers() });
  } catch (error) {
    if (!(error instanceof APIError) || error.statusCode >= 500) throw error;
    return fieldError("password", error.statusCode === 429 ? error.message : "This is not your password");
  }
  return { success: true, data: makeProof(user.sessionId) };
}

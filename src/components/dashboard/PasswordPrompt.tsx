"use client";

import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { Button, FormField, Modal, ModalActions, PasswordInput } from "@/components/ui";
import { explainError } from "@/lib/browser-errors";
import { connectPrompt } from "@/lib/password-proof";
import { confirmPassword } from "@/lib/server/password-proof-actions";

/** Asks for the password before the first change in a tab. In the dashboard layout, once. */
export function PasswordPrompt() {
  const [open, setOpen] = useState(false);
  const answer = useRef<(proof?: string) => void>(undefined);

  useEffect(
    () =>
      connectPrompt(() => {
        setOpen(true);
        return new Promise((resolve) => {
          answer.current = resolve;
        });
      }),
    []
  );

  function close(proof?: string) {
    setOpen(false);
    answer.current?.(proof);
  }

  return (
    <Modal
      open={open}
      onOpenChange={(next) => !next && close()}
      title="Enter your password"
      description="Once in this tab, before the first change. It keeps the apps on this address from changing anything in your name."
    >
      {open && <Question onAnswer={close} />}
    </Modal>
  );
}

/**
 * Not a `Form`: the action that asked is still running, and React keeps every form action busy until all of them are
 * done. This one would then never finish after a wrong password.
 */
function Question({ onAnswer }: { onAnswer: (proof?: string) => void }) {
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    try {
      const result = await confirmPassword(form);
      if (result?.data) return onAnswer(result.data);
      setError(result?.error);
    } catch (failure) {
      setError(explainError(failure));
    }
    setPending(false);
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <FormField id="proof-password" label="Password" error={error}>
        <PasswordInput id="proof-password" name="password" autoComplete="current-password" autoFocus aria-invalid={error ? true : undefined} aria-describedby={error && "proof-password-text"} />
      </FormField>
      <ModalActions>
        <Button variant="outline" onClick={() => onAnswer()}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          Continue
        </Button>
      </ModalActions>
    </form>
  );
}

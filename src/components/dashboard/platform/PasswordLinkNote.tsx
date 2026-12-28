import { Callout, CopyButton, InlineCode } from "@/components/ui";
import type { PasswordLink } from "@/lib/server/account-links";

/** The link with which someone chooses a password. The admin hands it over, also when no email can be sent. */
export function PasswordLinkNote({ made, email, valid }: { made: PasswordLink; email: string; valid: string }) {
  return (
    <Callout variant="success">
      <p>
        {made.sent ? `Emailed to ${email}. You can also give them this link yourself.` : `Give this link to ${email}, for example in a chat.`} They
        choose a password with it. It works once, for {valid}.
      </p>
      <p>
        <InlineCode>{made.link}</InlineCode>
      </p>
      <CopyButton text={made.link} variant="outline" size="sm">
        Copy link
      </CopyButton>
    </Callout>
  );
}

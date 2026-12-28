# Second step, passkeys and looking as someone else

Two stricter ways to sign in, and one tool to help people. Accounts, passwords and verification
need no setting; for [single sign-on](./single-sign-on.md) see its own guide.

## Verify an email address

The link in the email only works in a browser that is signed in to that account. Someone who opens it on another
device signs in there first and opens it again. This way, nobody can sign up with your address, wait for you to click
the link, and keep the password. Got a link for an account you did not make? **Forgot password** gives it to you.

## Turn them on

The second step and passkeys are **off** at first. An admin switches each one under **Settings > Server**, or in the wizard.
People then find it in **My account** and decide for themselves.

| | Second step | Passkeys |
| --- | --- | --- |
| Is | A code from an app on the phone, after the password | A fingerprint, a face, the screen lock or a security key instead of a password |
| Set up | Enter the password, scan the QR code, enter one code | Follow the browser; a name is optional |
| Phone or key lost | Use one of the backup codes shown when it was set up | Sign in with the password, and remove the passkey |
| Switched off again | People who use it keep needing it, and can turn it off themselves. Nobody new can turn it on | No new passkeys can be added |

**The second step is asked after a password only.** Signing in with a passkey or through single sign-on does
not ask for it: the passkey already proves the device, and the other website checks its own people. Does every
sign-in need a second step? Then ask for it there, or leave passkeys off.

Passkeys do not work on an IP address, and belong to the address of the site (`APP_URL`, or `BETTER_AUTH_URL` when set). Move to another
domain and people have to add them again.

Lost both the phone and the backup codes? There is no button for it. Someone with access to the database sets
`two_factor_enabled` of that user to false and deletes their row in `TwoFactor`.

## Admins and two-factor

An admin without two-factor sign-in is asked to turn it on, and can always do so under **My account**, also while it is off
for everyone else.

The first change in every tab asks for the password again. Apps share the address of the dashboard, so this keeps
an app from changing something with your session.

## Activity

**Activity** shows sign-ins, failed ones, changes to passwords, two-factor and passkeys, looking as someone else, and every
change of a route, a setting or an account. Entries are kept for 90 days.

## Look as someone else

To see what a person sees, an admin opens them on the **Accounts** page and chooses **Look as** and their name.

- A bar at the top of every dashboard page says whose account you are looking at, with a button to go back.
- It ends by itself after an hour. Signing out ends both.
- Not possible for another admin.
- Every time is written under **Activity**.

**What you do there is real**: it is saved as if the person did it. You cannot see or change how they sign in:
their password, passkeys, second step and signed-in devices.

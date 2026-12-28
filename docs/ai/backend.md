---
read_when: API route, server action, sign-in, single sign-on, permissions, uploads, rows of a person, the activity log, notifications
---

# Backend and security

## Choose the entry point

| Need | Use |
| --- | --- |
| Show data on a page | Server component calling a service |
| A form or button in this app | Server action |
| Download, outside client, client-side paging | Route handler |
| Anything about routes or the address of the server | `proxy.service.ts`, see [proxy.md](./proxy.md) |

## Guards

Permissions are written `resource:action` and come from the pages in `src/config/nav.ts`. There are two kinds of accounts. An **admin** (`User.superAdmin`) has every permission. A **visitor** only has those of pages without `platform: true`: opening apps, and their own account.

| Where | Use |
| --- | --- |
| Page | `await requirePageAccess("/dashboard/platform/users")` as the first line, with the address from `nav.ts`. A page below it passes the same address |
| Page, extra permission | after that line: `await requireVerifiedAllPermissions("platform:site")` |
| Server action | `withActionPermission(["platform:users"], async (user) => { ... })` |
| Route handler | `withPermissionAndRateLimit(["platform:users"], async (request, user) => { ... })` |
| Route handler, any signed-in user | `withAuthUserAndRateLimit(async (request, user) => { ... })` |

- The permission argument of the `with...` helpers is an **array**.
- Check permissions, never `superAdmin` or a role name. Use `getPermissions(user)` and `isAllowed` from `@/lib/rbac`, and pass a boolean to the client. `getRoleName(user)` is the word to show.
- Every guard except `requireAuth` needs a verified email.
- Failed page and action guards go to `/login`, `/verify-email` or `/forbidden`. Route handlers answer 401 or 403.

### Add a permission

1. Add it to the page in `src/config/nav.ts`: `permission` opens the page. The type and the menu follow. A page for admins gets `platform: true` and an address below `/dashboard/platform`.
2. Guard the page, every action and every route. `tests/unit/pages.test.ts` checks the pages, and `tests/unit/access.test.ts` that every action and route asks. Neither knows whether it is the right permission.

### Change accounts

Every check that asks what someone may do ends in `getPermissions`. Do not add
another way.

- A change that is only allowed while something stays true ("one admin is left") runs in `changeWithRules` from `src/lib/server/rules.ts`, **inside the service function**, so no caller can forget it. Throw `RuleError` with a message for the user; `showRules` from `action-helpers.ts` makes it the answer of the action. `setSuperAdmin` in `user.service.ts` is the example.
- The first admin, and the way back in for one: `saveAdmin` and `countAdmins` in `src/lib/server/admin-account.ts`, for the wizard, the seed and `portslash reset-admin`.
- Never set someone else's password: whoever knows it can sign in as them and read their data. Make a link with `sendResetLink` or `sendWelcomeLink` from `src/lib/server/account-links.ts`. It is emailed when that works, and always shown to the admin, because many servers send no email.
- Email is set up under Settings, Server (`EmailConfig`), or else with `SMTP_*`. Check `await isEmailReady()` before you say that an email is on its way. Send with `sendInBackground` when nobody waits for the result, never with `void`: the server may stop first.

## Route handlers

```ts
export const POST = withPermissionAndRateLimit(["platform:projects"], async (request, user) => {
  const parsed = parseBody(projectSchema, await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  const project = await createProject(user.id, parsed.data);
  return NextResponse.json({ data: project }, { status: 201 });
});
```

- Success: `{ data }` or `{ data, total }`. Failure: `{ error: string }`. The client helpers `apiFetch` and `apiFetchList` depend on it.
- Status codes: 400 bad input, 401 signed out, 403 not allowed, 404 not found, 429 too many requests, 503 service not set up.
- A route with `[id]` takes the second argument of Next.js as the third of the handler: `async (request, user, { params }: { params: Promise<{ id: string }> }) => { const { id } = await params; ... }`.
- `params` is a promise: `const { id } = await params;`. Check ids of your own models with `validateCuid(id)`. User ids are not cuids.
- Lists get `_start`, `_end`, `_sort`, `_order` and `_search` from `useServerTable` (or `useCrudList` below it), and any extra `filters` you pass. `parseListQuery(params, SORT_FIELDS)` reads them safely. Check filters against allowed values too, and never pass anything else on to Prisma. After an action that changes the rows: `useRefreshList(resource)`.

## Server actions

Take `formData`, read it with `parseForm` and answer with an `ActionResult`. See
[forms.md](./forms.md). What to do with errors is in [errors.md](./errors.md).

## Rows of a person

Plain `where: { id }` queries are **not** scoped: any signed-in user could reach any row. A row of one person has a
`userId` (with `onDelete: Cascade` and an index), and every read, update and delete names it:

```ts
await prisma.notification.updateMany({ where: { id, userId: user.id }, data });
```

- Take `userId` from the guard, never from the form, the address or the request body.
- A table of the server itself, such as `EmailConfig`, is only reached with a `platform:` permission. List it in `tests/unit/access.test.ts`.
- A list that only grows (a log, history, events): page with a cursor, not `skip` and `count`. `listSecurityEvents` in `src/lib/server/services/security-log.service.ts` is the example: an index with the order of the list, one row more than a page to know if there is a next one, and a row comparison for the cursor.
- Log every change of routes, settings and accounts with `logSecurity`, after it worked. It is the page **Activity**. Never put passwords, tokens or whole records in it.
- Tell people what others changed for them with `notify` from `src/lib/server/services/notification.service.ts`, after it worked: `notify([userId], { title: "You are now an admin", href: "/dashboard" })`. Leave out the person who did it. Never put a link that signs in, or a secret, in it. The bell reads them through `/api/notifications` and `markNotificationsRead`.
- The bell is also pushed to phones and computers, by `notify` itself: never send a push of your own. A title shows on a locked screen, so one with an email address or private data gets a `pushTitle` without it: `{ title: "kenji@example.com has an account", pushTitle: "Someone has an account" }`. `text` is never pushed.
- Only for things a person has to know or do. What everyone may look up later belongs in the activity.
- Do not check first whether a value is taken: two requests at once both pass. Let the database refuse it and catch `isDuplicate` from `src/lib/server/prisma-errors.ts`. The action answers `fieldError("number", "...")`, which is `{ error, fieldErrors: { number: "..." } }`.
- Answer 404, not 403, when the row belongs to someone else. Test that a foreign id finds nothing.

### Change the database

After a change to `prisma/schema.prisma`: `npm run db:migrate -- --name what_changed`, then `npx prisma generate`.

It answers "the environment is non-interactive"? It wants to ask something, mostly because the change can
lose data or fail on rows that are there, and an agent has no terminal to answer in. Think about the warning above that
line first. Then write the migration without the question, and read the SQL before you apply it:

```bash
folder=prisma/migrations/$(date -u +%Y%m%d%H%M%S)_what_changed && mkdir "$folder"
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script -o "$folder/migration.sql"
npx prisma migrate deploy && npx prisma generate
```

Never edit a migration that ran already, and never `migrate reset` a database without asking.

## Sign-in and secrets

- Better Auth with Argon2, set up in `src/lib/server/better-auth.ts`. Extend it there. Never compare passwords or create sessions yourself. A password is only ever hashed by `hashPassword` in `src/lib/server/password.ts`.
- Settings that an admin switches, such as public sign-up: read them with `getSiteConfig` from `src/lib/server/site-config.ts`, save with `saveSiteConfig`. Whether people may sign up: `isSignupEnabled()`.
- Anyone can call `/api/auth/*` directly, without our forms. A rule for sign-up or sign-in belongs in `hooks.before` in that file, not only in the server action.
- An email address is only verified in a browser that is signed in to that account (`ownAccount()` in `own-account.ts`): anyone can sign up with the address of someone else. Before that, the account cannot add a passkey or a second step. Its owner takes it over with "Forgot password".
- A change through `withAuthUser` or `withPermission` from another website is refused (by the `Origin` header). A route that other websites must call does not use them.
- Single sign-on: [the guide](../guide/single-sign-on.md) says how it works. The other website is a provider of Better Auth (`getSsoProvider` in `sso-provider.ts`), so `state` and PKCE protect it. Its tokens are only read by `readSignInToken` and `readLogoutToken` in `sso-tokens.ts`, never with `decodeJwt` first. Who may come in is decided by `getRefusal` in `sso.service.ts` alone. Never take a role from the other website.
- Link to `/sso` with a plain `<a>`: `Link` opens addresses ahead of time, and this one starts a sign-in.
- Never send someone to an address from a link or form. After sign-in: `getPathAfterLogin`. Never show text from the address either.
- Compare a secret that someone sends with `isSameSecret` from `src/lib/server/same-secret.ts`, never with `===`.
- Never log passwords, tokens, reset links or `env` values.
- Limits on attempts are in `RATE_LIMITS` in `src/lib/server/rate-limit.ts` and counted in the database. `checkAuthRateLimit` covers the `/api/auth` paths, for forms and direct calls; the route helpers above include the API limit. Another action that can be abused: `checkRateLimit`.
- A page that loads something from an outside address (script, font, frame, request) needs that address in the Content-Security-Policy in `next.config.ts`. Add only the one address, never `*`.

## The wizard

`/setup` works before anyone has an account, so no session protects it. Its actions, in `src/lib/server/setup-actions.ts`, start
with `withSetupKey`: the key that `setup.sh` printed, checked by the proxy. `closeSetup` ends it for good. `createFirstAdmin`
refuses when there is an admin. Its forms are those of Settings, in `src/components/dashboard/server`: one place for each setting.

A new address of the server is undone after two minutes unless someone opens it. `/confirm-address` keeps it, with a token that
can do nothing else. The proxy writes it to `APP_URL` and starts the dashboard again.

## Second step, passkeys and looking as someone else

- Ask for a permission, never `user.superAdmin` alone, before showing or changing platform data. The dashboard suggests two-factor sign-in to an admin on a real site, who can always turn it on. It is not forced.
- **Password before changes:** apps share the address of the dashboard, so their scripts can send requests with the session of an admin. `withActionPermission` therefore refuses every action with a `platform:` permission unless the password was given in this tab (`hasProof` in `src/lib/server/password-proof.ts`). `useServerAction`, `Form` and `ConfirmDialog` run actions through `runAction` from `src/lib/password-proof.ts`, which asks and tries again. Call an action in another way: use `runAction` too. Never keep the proof in a cookie or in storage. Change platform data in actions only, not in API routes.
- The security log (`logSecurity` in `security-log.service.ts`) has sign-ins, and changes to routes, settings and access. `securityEvents()` in `security-events.ts` writes what goes through Better Auth; a new platform action that changes access calls it itself. Never put a password, code or link in it.
- One-time codes in `Verification` are stored hashed: find or delete them through Better Auth, never by `identifier` with Prisma.
- Both are **off** until an admin switches them on under Settings, Server, or in the wizard (`twoFactorEnabled`, `passkeyEnabled` in `SiteConfig`). The check is in `hooks.before` in `better-auth.ts`: a new second step or a new passkey is refused while it is off. People who already have a second step keep needing it, so an admin cannot lock them out.
- Second step: the better-auth `twoFactor` plugin. Sign-in with the password goes on to `/login/two-factor` (`verifyTwoFactor` in `auth-actions.ts`): six digits are a code of the app, anything else is a backup code. Paths that ask for the own password again share one limit (`ASKS_PASSWORD` in `rate-limit.ts`). The page My account shows it with `SecuritySettings`.
- Passkeys: the `passkey` plugin from `@better-auth/passkey`. Its origin and name come from `BETTER_AUTH_URL` and `siteConfig`. The sign-in button is `PasskeyButton`.
- The browser side is `authClient` in `src/lib/auth-client.ts`. Use it only in client components; the server decides what is allowed.
- Looking as someone else (impersonation): `impersonation()` in `impersonation.ts`. Only an admin starts it, never as another admin, and each start is in the activity. The session row says who looks (`Session.impersonatedBy`, `user.impersonated` in code), because a browser can drop a cookie. It ends one hour after the start, and cannot change or see how the person signs in (`OWNER_ONLY`). The signed cookie `impersonator` is only the way back: it holds the session of the admin **and** the one it was made for, so it is worth nothing in any other session. Signing out ends both. `ImpersonationBanner` shows above every dashboard page while it runs.

## Files

- Upload through `putObject`, `getSignedUrlForKey` (private files), `getPublicUrl` (files everyone may see) and `deleteObject` in `src/lib/server/r2.ts`. Store the key in PostgreSQL, never the file.
- Read an upload with `readUpload` from `src/lib/server/file-check.ts`: it checks the size and the real type from the first bytes. Save it with the type it returns, never the one the browser sent. Build the key yourself; never use the file name as the path.
- Text with pictures, and a picture from another website: [rich-text.md](./rich-text.md). Never `fetch` an address that a user gave; `fetchPicture` is the safe way.
- Vercel refuses a body above 4.5 MB. Larger files need a signed address, so the browser sends them to the bucket directly.

## Live updates

Send a message to the browsers that watch a page with `await publish(channel, message)` from `src/lib/server/live.ts`, after the change
is saved. A route that streams uses `liveStream(request, channel)` in the same file, guarded like any route.
In the browser, `useLiveUpdates(url, onMessage, onReconnect)` from `src/hooks/use-live-updates.ts` reconnects by itself; read again in `onReconnect`, because messages in between are gone. It goes
through PostgreSQL (LISTEN/NOTIFY), so it reaches browsers on every server. A message is at most 8000 bytes: send an id, not a row.

Several servers run this app. Keep nothing in the memory or on the disk of one that another needs: use the database or R2.

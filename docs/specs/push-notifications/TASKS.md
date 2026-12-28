# Push notifications: tasks

The work of [SPEC.md](./SPEC.md), in pieces that one session can finish. Do one with the skill `next-task`.
How to split: [features.md](../../ai/features.md#2-tasks).

## [x] 1. The table and the three settings are there (strong model)

- **Proves:** AC-1 (nothing changes without keys)
- **Do:** add model `PushSubscription` as under "Data" of the spec, with `@@index([userId])` and `@@index([sessionId])`, and its back relations on `User` and `Session`. Migrate with `npm run db:migrate -- --name add_push_subscription`. Add `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` to `env.ts`, optional; only some of the three set is an error at the start that names them.
- **Change:** `prisma/schema.prisma`, `src/config/env.ts`, `.env.example`, `docs/guide/getting-started.md`, `README.md` (the "Settings (.env)" table: Required "No"; make keys with `npx web-push generate-vapid-keys`)
- **Copy from:** `readOwnSystem` in `src/config/systems.ts`, for "all or none"
- **Read:** [Change the database](../../ai/backend.md#change-the-database)
- **Not in this task:** any code that uses the table
- **Check:** `grep -q "model PushSubscription" prisma/schema.prisma && grep -q VAPID_PUBLIC_KEY .env.example && npx vitest run tests/unit/docs.test.ts`

## [x] 2. What goes in the bell is sent to the saved devices (strong model)

- **Proves:** AC-3, AC-5, AC-6
- **Do:** `npm install web-push` and `npm install -D @types/web-push`. `sendPush(userIds, message)` sends to devices whose session has not expired; the message is `{ title, href }`, never `text`. 404 and 410 delete the device; other failures are reported with the kind `push`, without address or keys. Each send has a time limit of 10 seconds. `notify()` calls it after saving, with `sendInBackground`. `NewNotification` gets `pushTitle`; set it in `tenant-actions.ts` for every title with an email address: "Someone joined Acme", "Someone left Acme".
- **Change:** `src/lib/server/services/push.service.ts`, `src/lib/server/services/notification.service.ts`, `src/lib/server/tenant-actions.ts`, `eslint.config.mjs`, `tests/unit/push.test.ts`
- **Copy from:** `src/lib/server/services/notification.service.ts`, for errors that never stop the change
- **Read:** [Rows that belong to a tenant](../../ai/backend.md#rows-that-belong-to-a-tenant)
- **Not in this task:** saving a device, the screen
- **Check:** `npx vitest run tests/unit/push.test.ts`

## [x] 3. A device can be saved and removed (strong model)

- **Proves:** AC-4, AC-7, AC-8
- **Do:** schema of `endpoint`, `p256dh`, `auth`; the endpoint is https and its host is one of the list under "Security & access" (compare the host itself or `.` plus the host, never a part of the text). Actions save, remove and send a test. Refused while `isImpersonated()`, and without keys. A known endpoint moves to this person and session. At most 10 devices a person, the oldest goes. Rate limit `push`: 20 in 15 minutes. A test that a signed-out session takes its device with it is the relation of task 1: check it in the schema test or by hand, and say which.
- **Change:** `src/lib/validation/push.ts`, `src/lib/server/push-actions.ts`, `src/lib/server/services/push.service.ts`, `src/lib/server/rate-limit.ts`, `tests/unit/push.test.ts`
- **Copy from:** `src/lib/server/impersonation-actions.ts`, for a small action file
- **Read:** [Server actions](../../ai/backend.md#server-actions)
- **Not in this task:** the screen and the service worker
- **Check:** `npx vitest run tests/unit/push.test.ts tests/unit/access.test.ts`

## [x] 4. A person turns it on in Account settings

- **Proves:** AC-1, AC-2, AC-9, FR-4
- **Do:** `public/sw.js` handles only `push` and `notificationclick`, and only opens addresses of this site. The section "Notifications on this device" shows only with keys, has on, off and test, asks permission after a press, says how to allow it when refused, and on iPhone and iPad outside the installed app says to add it to the home screen first. In the dashboard layout, a part that draws nothing saves a device again that the browser has and the server not.
- **Change:** `public/sw.js`, `src/components/dashboard/PushSettings.tsx`, `src/app/dashboard/settings/page.tsx`, `src/app/dashboard/layout.tsx`
- **Copy from:** `src/components/dashboard/SecuritySettings.tsx`
- **Read:** [Settings page](../../ai/page-patterns.md#settings-page)
- **Not in this task:** caching of pages, which the spec leaves out
- **Check:** `test -f public/sw.js && npm run typecheck`

## [x] 5. Measured, documented and checked

- **Proves:** every `AC-*` row
- **Do:** rows for `PushSubscription` in `fill.sql` and calls of the new functions in `functions.speed.ts`. A rule in `docs/ai/backend.md` (news goes through `notify`, never a push by itself; `pushTitle` for titles with personal data). The row "Notifications" in the features of `README.md`, and an item on the homepage in the area "Background work". Try the main task on the screen. Then `review-change` in a new session.
- **Change:** `tests/speed/fill.sql`, `tests/speed/functions.speed.ts`, `docs/ai/backend.md`, `README.md`, `src/config/home-features.ts`
- **Check:** `npm run check`

## Notes for the next task

- Task 4: the part that saves again may call `savePushDevice` on every visit: a saved device writes nothing and does not count against the limit. Ignore its error.
- `isPushOn()` in `push.service.ts` says whether the setting shows.

- Left to do: `review-change` in a new session.
- A person tries AC-2 on a real Android phone and an iPhone after deploy. An agent cannot: say so in the report.

---
title: "Push notifications"
slug: "push-notifications"
status: implementing
created: "2026-12-27"
updated: "2026-12-27"
owner: ""
---

# Push notifications

## Problem / outcome

The bell only helps while the app is open. A person who started a long task, or waits for an invitation or
a role, has to come back and look. With push notifications the news of the bell also reaches their phone or
computer, also when the app is closed.

## Scope & non-goals

**In scope**

- Turn push on and off per device in Account settings, off at first.
- Everything that `notify()` puts in the bell is also pushed to the devices of those people.
- A button that sends a test notification to this device.
- A hint on iPhone and iPad: add the app to the home screen first.
- On only when both VAPID keys are set.

**Non-goals (explicit)**

- Working offline. The service worker stores no pages and no data.
- A choice per kind of notification, quiet hours or grouping.
- Email or SMS, and push for people without an account.
- A native app, and Firebase.

## Users & scenarios

| Actor | Scenario |
|-------|----------|
| Any signed-in person | Turns push on for their phone, and presses "Send a test" |
| Operator | Starts a long report, closes the app, and is told when it is done |
| Tenant admin | Is told that someone joined or left |
| Someone who signs out | Gets nothing on that device any more |

## Functional requirements

| ID | Requirement |
|----|-------------|
| FR-1 | `public/sw.js` shows a pushed message and opens its page when pressed. It handles nothing else |
| FR-2 | Account settings has "Notifications on this device": on, off and test. Permission is only asked after a press |
| FR-3 | A device is saved with the person and their session. It is gone when the session is: sign-out, a changed or reset password, a deleted account |
| FR-4 | A device that is on in the browser but unknown to the server is saved again on the next visit of the dashboard |
| FR-5 | `notify()` sends to the devices of those people whose session has not expired, after the answer, without delaying it |
| FR-6 | A device that the push service says is gone (404 or 410) is deleted. Other failures go to the error log and change nothing else |
| FR-7 | A message holds a title and an address in the dashboard, never `text`. A title with an email address has a `pushTitle` without it |
| FR-8 | A person keeps at most 10 devices; the oldest goes |

## Acceptance criteria

| ID | Criterion |
|----|-----------|
| AC-1 | Without VAPID keys there is no setting, nothing is sent, and the app works as before |
| AC-2 | On a device that is on, "Send a test" shows a notification, and pressing it opens the app |
| AC-3 | A finished background task is pushed to the person who started it, and to nobody else |
| AC-4 | After signing out, or a password reset, that device gets nothing |
| AC-5 | "Kenji joined Acme" is pushed without the email address |
| AC-6 | A push service that fails or is slow leaves the action and the bell as they are |
| AC-7 | An address that is not of a known push service is refused when a device is saved |
| AC-8 | While looking at the site as someone else, no device can be saved |
| AC-9 | A person who refused permission reads how to allow it in the browser |

## Technical approach (this repo)

- **Data:** new table `PushSubscription`: `userId`, `sessionId` (both deleted with them), `endpoint` (unique), `p256dh`, `auth`, `createdAt`. No `tenantId`: a device belongs to a person, as a notification does.
- **Validation:** `src/lib/validation/push.ts`: the three values of the browser, and the allowed hosts.
- **Services:** `src/lib/server/services/push.service.ts` (save, remove, send). `notify()` in `notification.service.ts` calls it, and gets the optional `pushTitle`.
- **API:** none. Server actions in `src/lib/server/push-actions.ts`.
- **UI:** a section on Account settings in `src/components/dashboard`, and the check of FR-4 in the dashboard layout.
- **Settings:** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a `mailto:` address) in `env.ts`, `.env.example`, README and Getting started. All three or none.
- **Package:** `web-push`, on the server only.
- **Start:** by hand, because it is not a list that people edit.

## Security & access

- **Auth / roles:** every verified, signed-in person, for their own devices only. No new permission.
- **Ownership / IDOR:** remove with `where: { endpoint, userId }`. The same browser used by another person moves to that person.
- **Requests to other servers:** the address comes from the browser and the server posts to it. Only https to `fcm.googleapis.com`, `updates.push.services.mozilla.com`, `*.push.apple.com` and `*.notify.windows.com`.
- **Secrets / PII:** the private key stays on the server. The content of a message is encrypted on its way, but shows on a locked screen: no email addresses and no data of customers beyond names in the title.
- **Limits:** saving a device and sending a test are rate limited.

## Observability / errors

- **User-visible errors:** permission refused, browser without push, and "Could not turn on. Try again."
- **Logging:** failures with the kind `push`, without the address or the keys of a device.

## Definition of done

- [ ] Spec `status` updated (`implementing` → `done` when merged).
- [ ] `npm run check` passes.
- [ ] Acceptance criteria **AC-*** satisfied or explicitly deferred in spec with reason.
- [ ] Unit tests for who is sent to, what is in a message, refused addresses and gone devices; lines for speed.
- [ ] Tried by a person on a real Android phone and an iPhone at the deployed site.

## Decisions

- `web-push` may be added, with its types (`@types/web-push`).
- Everything in the bell is pushed.
- Names of a tenant, a role and a person may show on a locked screen. Email addresses may not.

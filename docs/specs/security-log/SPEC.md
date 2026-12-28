---
title: "Security log"
slug: "security-log"
status: done
created: "2026-12-27"
updated: "2026-12-27"
owner: ""
---

# Security log

## Problem / outcome

After a stolen password or a wrong change of access, nobody can say what happened. Success: a super
admin sees who signed in or failed to, and who changed access, without reading the database.

## Scope & non-goals

**In scope**

- A table `SecurityEvent`, written for everything that goes through Better Auth and for the platform actions.
- A page under Platform, newest first, 25 at a time. Entries are kept for 90 days.

**Non-goals (explicit)**

- Alerts, search, export, and changes inside one tenant (that is the activity log).

## Users & scenarios

| Actor | Scenario |
|-------|----------|
| Super admin | Looks who tried to sign in to an account, and from where |

## Functional requirements

| ID | Requirement |
|----|-------------|
| FR-1 | Sign-ins, failures, changes to passwords, two-factor, passkeys and impersonation are written down |
| FR-2 | Users added or removed, super admins, reset links, site settings and roles are written down |

## Acceptance criteria

| ID | Criterion |
|----|-----------|
| AC-1 | A wrong password gives one entry "Sign-in failed" with the address it came from, and no password |
| AC-2 | A password that still needs a code gives no "Signed in" |
| AC-3 | Only someone with `platform:errors` opens the page |
| AC-4 | A failure to write never stops the sign-in |

## Technical approach (this repo)

- **Data:** `SecurityEvent`
- **Validation:** `src/lib/validation/` - none, the page reads one id from the address
- **Services:** `src/lib/server/services/` - `security-log.service.ts`; the plugin `security-events.ts`
- **API:** `src/app/api/` - none
- **UI:** `src/app/dashboard/` + `src/components/dashboard/` - `platform/security/page.tsx`, like the activity page
- **Start:** by hand, because it belongs to the platform and not to a tenant

## Security & access

- **Auth / roles:** super admins only (`platform:errors`)
- **Ownership / IDOR:** platform rows, no tenant
- **Secrets / PII:** email and address of who signs in; never passwords, codes or links

## Observability / errors

- **User-visible errors:** none
- **Logging:** a failed write goes to the error log

## Definition of done

- [x] Spec `status` updated.
- [x] `npm run check` passes.
- [x] Acceptance criteria **AC-*** satisfied.
- [x] Tests added in `tests/unit/security-log.test.ts`.

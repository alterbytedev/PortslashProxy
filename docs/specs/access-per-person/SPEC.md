---
title: "Access per person"
slug: "access-per-person"
status: done
created: "2027-01-01"
updated: "2027-01-01"
owner: ""
---

# Access per person

## Problem / outcome

Every account opens every app with "Require login". An admin cannot give a client the shop and keep the camera to
themselves. Done: for each such route an admin can choose who gets in.

## Scope & non-goals

**In scope**

- A list of people per route with "Require login", in the dashboard and in the `portslash` command.
- A page that says "no access" to someone who is signed in and not on the list.
- The list of apps of a visitor shows only what they can open.

**Non-goals (explicit)**

- Groups and roles. A guest link without an account (the next feature). Rules by address, time or country.
- Routes with "Password" or "Public": they have no accounts.

## Users & scenarios

| Actor | Scenario |
|-------|----------|
| Admin | Edits a route, turns on "Only some people", picks accounts, saves |
| Visitor on the list | Signs in and opens the app |
| Visitor not on the list | Signs in and reads that they have no access, with who they are signed in as |

## Functional requirements

| ID | Requirement |
|----|-------------|
| FR-1 | A route keeps `people`: at most 100 email addresses, 6000 characters in all. Empty: everyone with an account, as now. The dashboard offers only accounts that exist |
| FR-2 | Admins always get in, whatever the list says |
| FR-3 | The list stays with the route through a rename, a change, turn off and on, and a backup with import |
| FR-4 | `sudo portslash edit shop --only ann@example.com,bob@example.com` and `--everyone`. The terminal cannot see the accounts, so it takes any address |
| FR-5 | A removed account does not get in. Its address leaves a list when the route is saved again |

## Acceptance criteria

| ID | Criterion |
|----|-----------|
| AC-1 | A visitor on the list gets the app; one who is not gets a 403 page, never the app and never a loop to the sign-in |
| AC-2 | The same for an app with an address of its own |
| AC-3 | A visitor who sends the header of the list themselves changes nothing |
| AC-4 | A route from before this feature behaves as before |
| AC-5 | An address with a quote, `$`, `;`, a space or a line break is refused, and nothing changes |
| AC-6 | The list of apps of a visitor leaves out the apps they cannot open |
| AC-7 | The activity log says who changed who can open a route |

## Technical approach (this repo)

- **Data:** none. The list is part of the route in `routes.json`, which is the truth for routes.
- **Proxy:** `routes.py` checks the list, `nginx.py` gives it to the gate as a header that it sets itself, and shows the
  page for 403. So the gate asks no table and no socket, and stays fast.
- **Validation:** `src/lib/validation/route.ts` — `people` of the form.
- **Services:** `src/lib/server/gate.ts` answers 204, 401 (not signed in) or 403 (not on the list).
- **API:** none new.
- **UI:** in `RoutePanel.tsx`, below "Require login": "Only some people", with a pick of the accounts.
- **Start:** the choice "Password" in `RoutePanel.tsx`, which also opens fields of its own.

## Security & access

- **Auth / roles:** only admins (`platform:site`) choose. The check is on the server, for every request.
- **Ownership / IDOR:** routes belong to the server, not to a person.
- **Secrets / PII:** email addresses are in `routes.json`, which only root can read. The Nginx settings are readable by
  every user of the server today, so the file with the lists must be closed to others (mode 600: Nginx reads it as root). They
  never reach an app or another visitor.

## Observability / errors

- **User-visible errors:** a wrong address or more than 100: at the field.
- **Logging:** the change in the activity log, not each visit (that is the history feature).

## Definition of done

- [x] `npm run check` and `npm run test:proxy` pass.
- [x] AC-1 to AC-7, with tests in `services/proxy`, `tests/unit/route-access.test.ts` and `tests/component/route-panel.test.tsx`.

## Open questions

None. Agreed: people one by one and no groups, nobody chosen means every account, and the dashboard only offers accounts
that exist.

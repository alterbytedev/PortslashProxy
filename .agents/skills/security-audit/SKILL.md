---
name: security-audit
description: Audits the security of this app and writes a report sorted from critical to low, with what to do. Checks Node.js, npm and Python packages, current CVEs, secrets, and the code of sign-in, access and the activity log. Use it when someone asks for a security audit, a CVE or vulnerability scan, whether the app is safe, or which packages to upgrade for security. Not for reviewing one change (review-change) or for fixing what was found (fix-bug).
---

# Security audit

Find, judge, report. Change no code and upgrade nothing: the user decides after reading. Only test systems of
this project, and never try to get into a live site.

## 1. Scan

1. `npm run security:audit -- --deep`, and `--url <site>` when the user names their own site. Read `security-reports/<date>-scan.md`.
2. Everything under "NOT checked" goes into the report. Docker or internet missing does not mean safe.

## 2. Judge each hit

A scanner guesses. For each one: is the version or line really ours, is the feature used, can someone reach it?

- Package: search the code for the plugin or function of the advisory. Not used: "low", and say why.
- Secret: never print it. Placeholder or only for development: "low". Real, also only in the history: "critical", and it must be replaced.
- Semgrep: read the lines around it.

## 3. Current CVEs

Databases lag behind. Search the web for advisories of the last months for `next`, `react`, `better-auth`,
`@better-auth/passkey`, `prisma`, `jose`, `argon2`, `nodemailer` and Node.js, and read the advisory itself for
the affected versions. Compare with `npm ls <name>`. Send package names and versions only, nothing of the project.
A CVE you could not confirm at its source is "Not sure".

## 4. Read the code

Follow [backend.md](../../../docs/ai/backend.md) for how it should be. Look at what changed since the last
report in `security-reports/`; without one, at all of it.

| Area | Ask |
| --- | --- |
| Sign-in (`src/lib/server/better-auth.ts`, `auth-actions.ts`, SSO) | Can someone take over, guess or enumerate an account? Second step, reset and verify links, session end |
| Looking as someone else | What stays after it ends? Does the server enforce it, not only a cookie? |
| Access (pages, `src/app/api`, `"use server"` files) | Does each one check on the server? Can an id reach a row of another person? Does the wizard stay closed? |
| Requests from outside (API, cron, single sign-on) | Signature or secret, `Origin` on a `POST` with a cookie, size and rate limit, what `X-Forwarded-For` is trusted |
| Server fetches and files (`fetch-picture.ts`, uploads) | Inside addresses, type and size checks |
| Activity log | Are sign-ins and changes of rights recorded, under the name of who did them? |
| Settings and deploy (`env.ts`, `next.config.ts`, `setup.sh`, `services/proxy`, `.claude`) | Defaults that are unsafe online, headers, secrets, what runs by itself |

Each finding needs "when X, then Y goes wrong, in `file:line`". Cannot write that? It goes under "Not sure".
Tried it in a test? Say "proven", else "from reading the code".

## 5. Report

Write `security-reports/<date>-report.md` in the language of the user, short and in plain words. Never in git.

| Level | Means |
| --- | --- |
| Critical | Anyone can get in or take data, or a real secret is public |
| High | Someone with an account gets more than theirs, or a known attack with little needed |
| Medium | Needs a high role, a click of the victim or a special setup, or weakens finding out what happened |
| Low | Hardening, hard to reach, or a feature we do not use |

1. **Result** in two or three lines: how safe, how many per level, what to do first.
2. **Findings** table, critical first: `# | Level | Problem, in words a non-expert understands | Where | What to do | Effort (small, medium, large)`.
3. **Details** of medium and higher, a few lines each: what an attacker does, the fix, proven or not. CVEs with their link.
4. **Upgrades** table: `Package | Now | Newest | Why (security or upkeep) | Risk`. Security first. Major steps one at a time.
5. **Not checked** and **Not sure**. What changed since the last report: new, fixed, still open.

In the chat: the result and the findings table, and the full path of the report. Then ask which ones to fix.

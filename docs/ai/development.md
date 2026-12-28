---
read_when: Starting a session that runs or tests the app, setting up this computer, a database or app that does not start
---

# Development

## Start of a session

Claude Code runs `./scripts/dev-ready.sh` by itself when a session starts (`.claude/settings.json`). Another
agent, or after a pull: run it before the app, a browser test or a migration. It does only what is
missing, so do not run `npm install`, `npm ci` or `docker compose` yourself first. Reading or changing
code needs no setup.

| It finds | It does |
| --- | --- |
| No `.env` | Copies `env.development`. A `.env` that is there stays |
| Packages that do not match `package.json` | `npm ci` |
| No PostgreSQL that answers | Starts it with `docker compose`. Docker has to be installed |
| A database on this computer | `prisma generate` and `npm run db:setup` |

It stops with a reason? Fix that reason. Do not make another database or another `.env` by hand.

## Run and test

| Need | Command |
| --- | --- |
| The app | `npm run dev`, then sign in with the local admin of the README |
| One test file | `npx vitest run tests/unit/x.test.ts` |
| Before a task is done | `npm run check`. It needs no database |
| Browser and speed tests | Only when the user says so, see [quality.md](./quality.md#how-much-to-run) |

The app already runs on port 3000? Use it. Stop only what you started.

## The server that keeps running

`./scripts/dev-service.sh` makes a second dev server (port 3100, folder `.next-live`, systemd user service
`alterbyte-dev`) and shows it on https in Tailscale. It follows the files of the folder it was made in, so a
person can try a change on a phone. Do not stop it, and use port 3000 for your own tests. Its logs:
`journalctl --user -u alterbyte-dev`. After a change of `package.json` or the schema:
`systemctl --user restart alterbyte-dev`.

## Settings

`env.development` is in git: throwaway values for one computer only, never a real key. A new setting that
development needs gets a line there too. Your own values go in `.env`, which stays out of git.

## One piece of work, one session

A new session knows nothing of the last one, so what it needs is written down, not remembered:

- A feature: `SPEC.md` and `TASKS.md` in `docs/specs`, and the skill `next-task`. What the next session must know goes in the notes of `TASKS.md`.
- A rule that stays true: the matching file in `docs/ai`.
- Commit each finished task when the user asks, so the next session starts from a clean folder.

<div align="center">

# alterbyte-saas-kit

**A starting point for business web apps, ready to build on.**

[![Documentation on DeepWiki](https://img.shields.io/badge/docs-DeepWiki-0B5CAD)](https://deepwiki.com/alterbytedev/alterbyte-saas-kit)

**[Read the documentation on DeepWiki](https://deepwiki.com/alterbytedev/alterbyte-saas-kit)**: explore the code, the architecture and how the parts fit together.

[Start](#start-on-your-computer) · [Deploy](#production) · [Features](#features) · [Build with AI](#working-with-ai) · [Guides](#documentation)

[![Vercel](https://img.shields.io/github/deployments/alterbytedev/alterbyte-saas-kit/Production?label=vercel)](https://github.com/alterbytedev/alterbyte-saas-kit/deployments)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)
![Node 26](https://img.shields.io/badge/node-26-339933?logo=nodedotjs&logoColor=white)
![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Speed test passed](https://img.shields.io/badge/speed_test-passed-brightgreen)
![Load balancer tested on 4 nodes](https://img.shields.io/badge/load_balancer-tested_on_4_nodes-brightgreen)

</div>

---

You get sign-in, roles and permissions, tenants with an activity log,
payments, work in the background, a link to your Python scripts, and a dashboard with ready-made tables,
charts and forms.

> **⚡ Fast, also when it is full.** With 20,000 people and 50,000 projects in the database, a page of a list
> takes 19 ms in the database and a search in all people 54 ms. All speed tests pass:
> [what was measured](./docs/guide/testing.md#speed).

> **Ready to scale.** Tested on 4 nodes behind a load balancer: one was stopped while pages were opened, and no
> request failed. Add more nodes when you need them, with a database that grows along:
> [several servers](#several-servers).

## Choose your path

| You want to | Go to | About |
| --- | --- | --- |
| Try or build the app on your computer | [Start on your computer](#start-on-your-computer) | 5 to 10 minutes |
| Put it online on **Vercel** | [Production on Vercel](#production-on-vercel) | 10 minutes, with the accounts ready |
| Put it online on **your own server** (Debian, Ubuntu) | [Production on your own server](#production-on-your-own-server) | 10 to 15 minutes, with a server and domain ready |
| Run several copies behind a **load balancer** | [Several servers](#several-servers) | 10 minutes to try it with Docker |
| Build features with AI | [Working with AI](#working-with-ai) | |

Then: [features](#features), [tests](#tests), [all guides](#documentation).

## Development

### Start on your computer

For **Ubuntu** or **Debian**, also a server or WSL on Windows.

```bash
sudo apt-get update && sudo apt-get install -y git
git clone https://github.com/alterbytedev/alterbyte-saas-kit.git
cd alterbyte-saas-kit
./scripts/install-dev.sh
```

The script installs what is missing (Node.js 26, Docker with PostgreSQL, screen), copies
[`env.development`](./env.development) to `.env`, fills the database and starts the app. Nothing to fill in.

**Done:** open http://localhost:3000 and sign in with `admin@admin.com` / `admin123` (only for your computer).

The app runs on a server? Run this on your own computer, then open the same address there:

```bash
ssh -L 3000:localhost:3000 your-userlogin@<your-server-IP-Address>
```

On a **Mac**, or by hand: [the steps one by one](./docs/guide/getting-started.md#by-hand).

### Every day

| Command | Does |
| --- | --- |
| `./scripts/dev-ready.sh` | After a restart or a `git pull`: does only what is missing |
| `npm run dev` | Starts the app. Emails are printed in this terminal |
| `screen -r alterbyte` | Looks at the app that `install-dev.sh` started (leave: Ctrl+A, then D) |
| `screen -S alterbyte -X quit` | Stops it |
| `npx vitest run tests/unit/x.test.ts` | One test, while you work |
| `npm run check` | All automatic tests, before you push |
| `npm run db:migrate` | A migration, after you change `prisma/schema.prisma` |
| `npm run generate:feature` | A new list with its table, page, forms, access and tests |
| `./scripts/dev-service.sh` | Optional, once: a dev server that always runs, on https in your Tailscale |

Making your own app of this template? [Start your app](./docs/guide/start-your-app.md). Claude Code runs
`dev-ready.sh` by itself in a new session, see [development for agents](./docs/ai/development.md).
[All commands](./docs/guide/getting-started.md#commands).

### Working with AI

Build a feature with three prompts. They work in Claude Code, Cursor and Codex. This example makes a page for
invoices; change the words to yours. No Opus or Sonnet? Take a strong model where it says Opus, and a cheaper one
for Sonnet.

#### 1. Make the spec

**Opus, medium effort**

```text
Make a spec for invoices.

Input: number, customer, amount, due date.
Output: a list with search. A button marks an invoice as paid.
Who: viewers look, operators add and change, admins delete.
```

The AI runs `npm run generate:spec`, fills in the spec, asks at most three questions, and waits. Read it and change what you want. Then, in the
same session:

```text
OK
```

It splits the work into tasks.

#### 2. Build it

**Sonnet, medium effort, in a new session**

```text
Next task of invoices.
```

It builds one task, tests it and stops. Look at the result, then send the same prompt in a **new session** until
all tasks are done. A new session has less to read, so it costs less.

A task marked "strong model"? Use Opus for that one.

#### 3. Review it

**Sonnet, in a new session.** Opus when it is about sign-in, permissions, data of customers or the database.

```text
Review this branch.
```

You get a list of mistakes. Then say which to repair:

```text
Fix 1 and 2.
```

All good? `Commit and push it.`

#### Other work

Each needs one prompt:

| You want | Model | Prompt |
| --- | --- | --- |
| A small change | Sonnet | `On the invoices page, show the due date in red when it is late.` |
| A bug fixed | Sonnet | `Saving an invoice shows "Server error", only for operators. Error: <paste it>` |
| Python or another tool | Opus | `When an invoice is late, our Python script makes a letter. That takes ten minutes.` |
| Only a simple list | None | `npm run generate:feature invoice number:text amount:money`, in the terminal. [All options](./docs/guide/developer-guide.md#add-a-list-people-can-edit) |

Stuck after two tries? Start a new session with Opus.

You do not run any script yourself: the AI does. `npm run check` fails on a new table that no spec names, also when
you used `generate:feature` without AI.

The AI picks the right skill by itself: `build-feature`, `next-task`, `review-change`, `fix-bug`,
`connect-system` or `security-audit`. How they work, and how to add a rule of your own: [Working with AI agents](./docs/guide/ai-agents.md).

### Connect your Python service (FastAPI)

Optional. `services/automation` is a FastAPI service that the app calls; both sign with **one secret**.
You need Python 3.11 or newer (`sudo apt-get install -y python3-venv`).

```bash
# Once, in the root of the project
echo 'AUTOMATION_URL="http://localhost:8000"' >> .env
echo "AUTOMATION_SECRET=\"whsec_$(openssl rand -base64 32)\"" >> .env
(cd services/automation && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt)

# Every time, in a second terminal
cd services/automation
set -a; eval "$(grep -E '^(APP_URL|AUTOMATION_SECRET)=' ../../.env)"; set +a
.venv/bin/uvicorn main:app --port 8000 --reload
```

Start the app again, so it reads the new settings. `curl http://localhost:8000/health` answers `{"status":"ok"}`.
<!-- samples:start -->
Then open **Other systems** in the menu and press **Calculate**.
<!-- samples:end -->
Add your own calls, long work, going online and problems: [Other systems](./docs/guide/other-systems.md).

### Security audit

Ask your AI agent: **"do a security audit"** (in Claude Code also `/security-audit`). It uses the skill
`security-audit`: scans, judges what it finds, reads the sign-in and access code, and writes a report sorted
from critical to low, with what to do. It changes no code.

```bash
npm run security:audit                                 # Node.js, npm audit, CVEs (osv.dev), old packages, secrets
npm run security:audit -- --deep                       # also gitleaks and Semgrep, needs Docker
npm run security:audit -- --url https://your.site      # also the headers of your own site
```

Reports are in `security-reports/`, which stays out of git: a list of weak spots is not for everyone. The
command alone is only the raw scan, the judged report comes from the AI.

## Production

Every live site needs a PostgreSQL database, a secret of its own and a first super admin. Never use the
values of `env.development` online. Your own app first needs
[a repository of your own](./docs/guide/start-your-app.md).

### Production on Vercel

**You need:** this code in your own GitHub repository, a [Vercel](https://vercel.com) account, and an empty
PostgreSQL database, for example at [Neon](https://neon.tech).

1. **Database:** make one and copy its address (`postgresql://…?sslmode=require`).
2. **Secrets:** run this on your computer, twice, and keep both values.

   ```bash
   openssl rand -base64 32
   ```

3. **Import** the repository at [vercel.com/new](https://vercel.com/new).
4. **Environment Variables:** fill in this block, click the first **Key** field and paste it all at once.

   ```bash
   DATABASE_URL=postgresql://user:password@host/db?sslmode=require
   BETTER_AUTH_SECRET=first-value-of-step-2
   CRON_SECRET=second-value-of-step-2
   ADMIN_EMAIL=you@example.com
   ADMIN_PASSWORD=Use-A-Strong-One-42
   ```

5. **Deploy.** The build makes the tables and the super admin. No `APP_URL` needed: it becomes the address Vercel gives.
6. **Sign in** at `/login`, then [finish](#after-the-first-deployment).

A new version: `git push`. Details, and **Preview** with a database of its own:
[On Vercel](./docs/guide/deployment.md#on-vercel).

### Production on your own server

**You need:** Debian or Ubuntu with 2 GB of memory and `sudo`, a domain whose `A` record points to the server,
and ports 80 and 443 open.

1. **Get the code** on the server (use the address of your own repository if you have one):

   ```bash
   sudo apt-get update && sudo apt-get install -y git
   git clone https://github.com/alterbytedev/alterbyte-saas-kit.git
   cd alterbyte-saas-kit
   ```

2. **Run the script:**

   ```bash
   sudo ./scripts/install-production.sh
   ```

3. **Answer its questions:** domain, email of the first super admin, a password (empty: one is made), an
   existing database (empty: PostgreSQL is installed), mail server (empty: later), Nginx `y`, https `y`.
4. **Done:** it prints the address and, when it made one, the password, shown only once.
5. **Sign in** at `https://your-domain/login`, then [finish](#after-the-first-deployment).

It also sets up the secret, the service that starts after a restart and a backup every night.

| Later | Command |
| --- | --- |
| A new version | `git pull && sudo ./scripts/install-production.sh` |
| Change a setting | `sudo nano /opt/alterbyte/.env && sudo systemctl restart alterbyte` |
| Is it running, what it says | `systemctl status alterbyte`, `sudo journalctl -u alterbyte -f` |

By hand, going back, backups: [On your own server](./docs/guide/deployment.md#on-your-own-server).
With Docker instead: [one image](./docs/guide/deployment.md#with-docker).

### Several servers

One server is enough for most apps. When it is not, run several copies behind a load balancer: sign-ins, limits,
tasks and live updates go through PostgreSQL, so any copy can answer any visitor. Try it with four copies, with Docker:

```bash
docker compose -f docker-compose.scale.yml up -d --build --scale app=4    # http://localhost:8090
docker compose -f docker-compose.scale.yml down -v                        # stop, and delete its database
```

Tested with four copies: one was killed while pages were opened, and no request failed. What real servers need, such as
PgBouncer and one place for migrations: [Several servers](./docs/guide/several-servers.md).

### After the first deployment

1. **Turn on two-factor** under **Account settings**. A super admin without it cannot open the pages under **Platform**.
2. **Email**, if you left it out: set the five `SMTP_*` settings and deploy or restart. Without them nobody can
   verify an address or reset a password.

   ```bash
   SMTP_HOST=smtp.resend.com
   SMTP_PORT=587
   SMTP_USER=resend
   SMTP_PASS=your-key
   SMTP_FROM=noreply@your-domain.com
   ```

3. **Check it** from your development computer: `npm run smoke https://your-domain`.

Payments, file uploads, single sign-on and push notifications are optional:
[all settings](./docs/guide/getting-started.md#settings).

## Features

| Area | Included |
| --- | --- |
| **Accounts** | Sign-up, by invitation or open to everyone. Email verification, password reset, settings. [Second step and passkeys](./docs/guide/sign-in-security.md), off until you turn them on |
| **Single sign-on** | One click from another website of yours: Keycloak, Auth0, Entra, Laravel, WordPress, Next.js or Firebase |
| **Roles** | Tenant admin, Operator and Viewer. You choose what each one can do |
| **Tenants** | Every customer has their own people and data. Or one tenant only, with one switch |
| **Background tasks** | Work of seconds or hours, with progress, pause and try again. It goes on when people leave the page |
| **Timed jobs and live updates** | Work on a timer, and pages that change by themselves |
| **Several servers** | [Copies behind a load balancer](./docs/guide/several-servers.md), with a check that tells it which ones can work |
| **Payments** | Stripe (dollars, subscriptions) or Xendit (rupiah), chosen in the site settings |
| **Activity log** | Who did what, kept for 90 days |
| **Notifications** | A bell for invitations, changed roles and a changed password, also pushed to a phone or computer |
| **Platform pages** | For super admins: tenants, users, roles, site settings, error log, security log, and looking at the site as someone else |
| **Error tracking** | An error ID for users, the failing line of code for you, and a report to paste into an AI |
| **Interface** | Tables, charts, forms, calendars, boards, file upload, PDF viewer, CSV import, signatures. For desktop and phone |
| **Writing** | An editor that saves by itself. Paste text with pictures from a website or Google Docs |
| **Other systems** | Call other systems and receive their messages safely. With a Python service to start from, and an API document at `/api/openapi.json` |
| **Public pages** | A homepage, forms without sign-in, two languages, a sitemap, and installing as an app |
| **Optional** | Email (SMTP) and file storage (Cloudflare R2) |

Not included: SAML, working offline, and more than one other website for single sign-on.

## Security

- Passwords are hashed with Argon2id.
- Every page, API route and server action checks access on the server. The open ones need a signature or a token, or are meant for everyone: the health check, error and speed reports, the API document and public forms, with a limit on how often.
- Sign-in, sign-up, password reset and the API are rate limited. A second step and passkeys can be turned on.
- Pages have security headers, with a Content Security Policy.
- Input is checked in the browser and again on the server.
- The error log removes passwords, tokens and email addresses.

## Tech stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 16 (App Router), React 19, TypeScript |
| Data | PostgreSQL, Prisma |
| Authentication | Better Auth |
| Interface | Tailwind CSS, shadcn/ui |
| Testing | Vitest, Playwright |

## Project structure

```text
src/app          Pages and API routes
src/components   Shared UI and layout
src/lib/server   Server-only code: auth, services, actions
src/config       Settings, navigation and site details
prisma           Database schema, migrations and seed
services         Your Python service, a program of its own
tests            Unit and end-to-end tests
scripts          Set up a computer or a server, build, checks
docs             Guides, AI rules and feature specs
.agents/skills   The steps AI agents follow. .claude/skills is a copy
```

## Tests

Short tests run with every change. Long ones only when you ask.

### Automatic

The AI runs these by itself. Run them yourself before a push. GitHub runs the first one and `npm run e2e:smoke` on every push.

| When | Command | Checks | Takes about |
| --- | --- | --- | --- |
| Every change | `npm run check` | Sign-in, permissions, data of tenants, forms, layout, code style, types, documents, safe packages | 1.5 minutes |
| A screen changed | `PAGES=/the/page npx playwright test pages` | That page is easy to use and fits a phone. Saves pictures in `test-results/pages` | 40 seconds |
| Routes, Nginx or access to a backend changed | `npm run test:proxy` | Every kind of access and change, with a real Nginx. Part of `npm run check` | 15 seconds |
| Sign-in, access or tenants changed | `npx playwright test auth` | Signing up, in and out in a real browser | 1 minute |

### On demand

The AI tells you which of these suit the change. Say "run it", or run it yourself.

| Command | Checks | Ask for it | Takes about |
| --- | --- | --- | --- |
| `npm run check:full` | **Everything on this page**, and the production build | Before a new version for your customers | 11 minutes |
| `npm run speed` | Every page and function with 20,000 people in the database | After a new page, list, table or query | 2 minutes |
| `npx playwright test pages` | Every page, large and on a phone | After a change to a shared component, colours or the layout | 4.5 minutes |
| `npm run e2e:smoke` | Sign-up, sign-in, access and one invitation, in a real browser | After a change to one of these. GitHub runs it anyway | 1.5 minutes |
| `npm run test:e2e` | All browser tests | After an update of Next.js or another large package | 8 minutes |
| `npx playwright test sso` | Single sign-on with another website | After a change to it | 35 seconds |
| `npx playwright test example` | The homepage opens | To see whether browser tests work on your computer | 15 seconds |
| `npm run test:coverage` | Which server code has no test | When you wonder what to test next | 1.5 minutes |
| `npx playwright test editor`, `npx playwright test tasks`, `npx playwright test systems` <!-- samples:start --> | The samples for writing, background tasks and the Python service | After a change to one of these | 30 seconds, 2 minutes, 50 seconds <!-- samples:end --> |

Times are from a small server with one processor core. Browser tests and speed need PostgreSQL on this
computer. How to set them up, and what each test covers: [Testing](./docs/guide/testing.md).

<!-- samples:start -->
## Samples

After signing in you see a finished sample dashboard. Open **All samples** in the menu for every component and
finished example pages. When your product is ready, remove them all with
`npm run samples:remove`. [More about samples](./docs/guide/samples.md)
<!-- samples:end -->

## Documentation

| For | Start at |
| --- | --- |
| All guides | [docs/README.md](./docs/README.md) |
| Settings, commands, problems | [Getting started](./docs/guide/getting-started.md) |
| Going online in detail | [Deployment](./docs/guide/deployment.md) |
| AI agents | [AGENTS.md](./AGENTS.md) |
| Contributors | [CONTRIBUTING.md](./CONTRIBUTING.md) |

## License

[MIT](./LICENSE)

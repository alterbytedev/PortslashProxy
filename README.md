<div align="center">

# portslash

**Give every app on your server its own address, from one dashboard.**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)
![Nginx](https://img.shields.io/badge/proxy-Nginx-009639?logo=nginx&logoColor=white)
![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![Python, no packages](https://img.shields.io/badge/core-Python_stdlib-3776AB?logo=python&logoColor=white)

[Install](#install) · [What it does](#what-it-does) · [Status](#status) · [How it works](#how-it-works) · [Development](#development) · [Documentation](#documentation)

</div>

---

portslash is a dashboard for an **Nginx** reverse proxy. Enter a name and where the app runs, and it has an address:

```text
localhost:4001       ->  https://example.com/shop/
192.168.1.20:8080    ->  https://example.com/camera/   (sign-in required)
the dashboard        ->  https://example.com/portslash
```

## Install

On Debian 12+ or Ubuntu 22.04+:

```bash
git clone https://github.com/alterbytedev/portslash-nginx-proxy.git
cd portslash-nginx-proxy
sudo ./setup.sh
```

It asks nothing, installs what is missing (Nginx, PostgreSQL, Node.js, certbot) and prints a link. Open it, make your account and
choose how people reach the server: **a domain, its IP address or a tunnel**. Then add your first route.

Updating, backups, removing it: [On your server](./docs/guide/deployment.md).

## What it does

- **As many routes as you want.** Add, change, turn off or delete them. No Nginx files to edit.
- **Rename an address** in one step. The old one can redirect to the new one.
- **Any backend:** this server, your network or a container, over `http` or `https`. WebSocket and streaming work without a setting.
- **Choose who can open each app:**

  | Access | Who gets in | For |
  | --- | --- | --- |
  | **Require login** (default) | People with an account on the dashboard | Apps without a sign-in of their own |
  | **Password** | Anyone with the username and password of that route | Sharing, scripts |
  | **Public** | Everyone | Apps with their own sign-in, or meant to be public |

- **Per route:** keep the prefix, the largest upload, a timeout, and an end time ("open for 2 hours").
- **Safe changes:** a setting that Nginx refuses is undone at once, and the other routes keep working.
- **Activity:** who changed which route, setting or account, and when.
- **Settings:** the address, defaults for routes, accounts, email, and a backup of all routes.

### Reaching it from the internet

portslash only manages Nginx, so any way to reach Nginx works. No public IP or domain? Point a tunnel to the port it listens on, `8080` by default:

| Tunnel | Command |
| --- | --- |
| Tailscale Funnel | `tailscale funnel --bg 8080` |
| Cloudflare Quick Tunnel (for trying, the address changes) | `cloudflared tunnel --url http://localhost:8080` |
| ngrok | `ngrok http 8080` |

## Status

| Part | State |
| --- | --- |
| Core: routes, Nginx settings, access, the `portslash` command | Done |
| Dashboard: routes, activity, accounts, settings, sign-in for apps | Done |
| `setup.sh` and the wizard at `/portslash/setup` | Done, new |
| A subdomain for each app, access per person | Later, when someone needs it |

The plan and the reasons are in [the spec](./docs/specs/portslash/SPEC.md).

## How it works

```text
Visitor --> Nginx --+--> /shop/       localhost:4001
                    +--> /camera/     signed in? --> 192.168.1.20:8080
                    +--> /portslash   the dashboard (Next.js)

Dashboard --unix socket--> portslash-ctl --> routes.json --> Nginx settings --> test, then reload or undo
```

- `/etc/portslash/routes.json` holds the routes, and the Nginx settings are made from it. PostgreSQL holds accounts, sessions and the log.
- The dashboard has no root rights. It sends requests to `portslash-ctl`, a small program that checks everything again.
- The terminal follows the same rules, also when the dashboard is down: `portslash add shop 4001`, `list`, `edit`, `rename`, `remove`, `status`, `reset-admin`.

More: [the proxy](./docs/ai/proxy.md).

## Security

- **Only add apps you trust.** All routes share one address, so in the browser they are not isolated from each other. An app can read what the dashboard shows to the person who is signed in.
- An app cannot change routes with the session of an admin: the first change in each tab asks for the password, and the proof stays in that tab.
- Apps never receive the cookies of the dashboard. An app with "Require login" gets the email address of the visitor in `X-Portslash-User`, and a visitor cannot fake it.
- When the dashboard is down, apps with "Require login" stay closed.
- An app that listens on all addresses can be reached around the proxy. The dashboard warns about it: let the app listen on `127.0.0.1`.
- Passwords are hashed with Argon2id, and sign-in is rate limited. Two-factor sign-in is available.

## Development

### Start on your computer

For **Ubuntu** or **Debian**, also a server or WSL on Windows. On a Mac, or by hand: [the steps one by one](./docs/guide/getting-started.md#by-hand).

```bash
git clone https://github.com/alterbytedev/portslash-nginx-proxy.git
cd portslash-nginx-proxy
./scripts/install-dev.sh
```

The script installs what is missing (Node.js 26, Docker with PostgreSQL, screen), copies
[`env.development`](./env.development) to `.env`, fills the database and starts the app.
Open http://localhost:3000/portslash and sign in with `admin@admin.com` / `admin123` (only for your computer).

The dashboard also needs the core. This one keeps its files in `/tmp` and leaves Nginx alone, so you can work on the
pages. The addresses of the routes do not open:

```bash
# Once, then start the app again
echo 'PROXY_SOCKET="/tmp/portslash-dev/ctl.sock"' >> .env

# Every time, in a second terminal
mkdir -p /tmp/portslash-dev
systemd-socket-activate --accept --inetd -l /tmp/portslash-dev/ctl.sock \
  -E PORTSLASH_FOLDER=/tmp/portslash-dev -E PORTSLASH_CONFIG=/tmp/portslash-dev/nginx.conf \
  -E PORTSLASH_NGINX_TEST=true -E PORTSLASH_NGINX_RELOAD=true services/proxy/ctl.py
```

With a real Nginx: `npm run test:proxy` starts one of its own, without root.

| Command | Does |
| --- | --- |
| `./scripts/dev-ready.sh` | After a restart or a `git pull`: does only what is missing |
| `npm run dev` | Starts the app |
| `npm run check` | All automatic tests, before you push |
| `npm run db:migrate` | A migration, after you change `prisma/schema.prisma` |

[All commands](./docs/guide/getting-started.md#commands).

### Project structure

```text
setup.sh         Installs, updates and removes portslash on a server
services/proxy   The core: rules for routes, Nginx settings, the portslash command, portslash-ctl
src/app          Pages and API routes of the dashboard
src/components   Its parts, shared and per feature
src/lib/server   Server-only code: sign-in, services, actions
src/config       Settings, menu and names
prisma           Database schema, migrations and the first admin
tests            Unit and browser tests
docs             Guides, rules for AI agents and specs
```

### Working with AI

Agents start at [AGENTS.md](./AGENTS.md). Three prompts build a feature, each in a new session:

1. `Make a spec for <feature>.` Say what goes in, what comes out, and who may use it. Read the spec, then answer `OK`.
2. `Next task of <feature>.` Until all tasks are done.
3. `Review this branch.` Then say which mistakes to repair.

The skills behind them are `build-feature`, `next-task`, `review-change`, `fix-bug` and
`security-audit`. How they work: [Working with AI agents](./docs/guide/ai-agents.md).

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

## Tests

Short tests run with every change. Long ones only when you ask.

### Automatic

The AI runs these by itself. Run them yourself before a push. GitHub runs the first one and `npm run e2e:smoke` on every push.

| When | Command | Checks | Takes about |
| --- | --- | --- | --- |
| Every change | `npm run check` | Sign-in, permissions, forms, layout, code style, types, documents, safe packages | 1.5 minutes |
| A screen changed | `PAGES=/the/page npx playwright test pages` | That page is easy to use and fits a phone. Saves pictures in `test-results/pages` | 40 seconds |
| Routes, Nginx or access to a backend changed | `npm run test:proxy` | Every kind of access and change, with a real Nginx. Part of `npm run check` | 15 seconds |
| Sign-in or access changed | `npx playwright test auth` | Signing up, in and out in a real browser | 1 minute |

### On demand

The AI tells you which of these suit the change. Say "run it", or run it yourself.

| Command | Checks | Ask for it | Takes about |
| --- | --- | --- | --- |
| `npm run check:full` | **Everything on this page**, and the production build | Before a new version goes online | 11 minutes |
| `npm run speed` | Every page and function with 20,000 people in the database | After a new page, list, table or query | 2 minutes |
| `npx playwright test pages` | Every page, large and on a phone | After a change to a shared component, colours or the layout | 4.5 minutes |
| `npm run e2e:smoke` | Sign-up, sign-in and access, in a real browser | After a change to one of these. GitHub runs it anyway | 1.5 minutes |
| `npm run test:e2e` | All browser tests | After an update of Next.js or another large package | 8 minutes |
| `npx playwright test sso` | Single sign-on with another website | After a change to it | 35 seconds |
| `npm run test:coverage` | Which server code has no test | When you wonder what to test next | 1.5 minutes |

Times are from a small server with one processor core. Browser tests and speed need PostgreSQL on this
computer. How to set them up, and what each test covers: [Testing](./docs/guide/testing.md).

## Documentation

| For | Start at |
| --- | --- |
| What portslash must do, and the plan | [The spec](./docs/specs/portslash/SPEC.md) |
| How the proxy works | [docs/ai/proxy.md](./docs/ai/proxy.md) |
| Installing, updating, backups | [On your server](./docs/guide/deployment.md) |
| Settings, commands, problems | [Getting started](./docs/guide/getting-started.md) |
| All guides | [docs/README.md](./docs/README.md) |
| Contributors | [CONTRIBUTING.md](./CONTRIBUTING.md) |

## License

[MIT](./LICENSE). The dashboard started from [alterbyte-saas-kit](https://github.com/alterbytedev/alterbyte-saas-kit).

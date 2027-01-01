<div align="center">

<img src="./docs/images/logo.svg" width="88" alt="">

# /Portslash

**A self-hosted Nginx web GUI: a reverse proxy manager that gives every app on your server its own web address.**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)
![Nginx](https://img.shields.io/badge/proxy-Nginx-009639?logo=nginx&logoColor=white)
![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![Python, no packages](https://img.shields.io/badge/core-Python_stdlib-3776AB?logo=python&logoColor=white)

[Install](#install) · [New here?](#new-here) · [A look around](#a-look-around) · [What it does](#what-it-does) · [How it works](#how-it-works) · [Status](#status) · [Development](#development) · [Documentation](#documentation)

</div>

---

portslash is an open source **Nginx web UI** for managing a **reverse proxy** on your own server or homelab, without writing
Nginx config files. Use a path (`example.com/shop/`) or a subdomain (`shop.example.com`), protect apps with a login, and reach
them through **Cloudflare Tunnel**, **Tailscale Funnel**, a domain with **Let's Encrypt** SSL, or an IP address.

Enter a name and where the app runs, and it has an address:

```text
localhost:4001       ->  https://example.com/shop/
192.168.1.20:8080    ->  https://example.com/camera/   (sign-in required)
the dashboard        ->  https://example.com/portslash
```

![The dashboard: web apps and TCP and UDP services, where they run, who can open them and whether they answer](./docs/images/routes.png)

## Install

On Debian 12+ or Ubuntu 22.04+:

```bash
git clone https://github.com/alterbytedev/portslash-nginx-proxy.git
cd portslash-nginx-proxy
sudo ./setup.sh
```

It asks nothing, installs what is missing (Nginx, PostgreSQL, Node.js, certbot) and prints a link. Open it, make your account and
choose how people reach the server: **a domain, its IP address or a tunnel**. Then add your first route.

That installs the newest code. For a released version, run `git checkout v1.0.0` before `setup.sh`.

Updating, backups, removing it: [On your server](./docs/guide/deployment.md). What changed: [CHANGELOG](./CHANGELOG.md).

## New here?

Your app runs on a port of a computer, such as `localhost:4001`. A **route** gives it a web address that people can open, and
says who may open it. You choose one of two kinds of address:

| | Shared address | Its own address |
| --- | --- | --- |
| Looks like | `https://example.com/shop/` | `https://shop.example.com/` |
| Think of it as | A room in one big building | A house of its own |
| Works with | Apps that can run under a path | Almost any app, without changing it |
| You need | Nothing extra | Your own domain, set up once |

- **Your own domain** is a name you rent, such as `example.com`. One domain is enough for all your apps.
- **Cloudflare Tunnel** is a private line between Cloudflare and your server. With it you need no public IP address and no open ports.
- **Base path** is the part after the address, such as `/shop`. An app on a shared address has to know it. Set it in the app
  (`basePath` in Next.js), then turn on **My app has a base path** in the route.

In the dashboard, **How it works** on the page Routes explains the same with your own addresses.

### Which address suits your apps

A shared address is also called "below a path". Not every app works that way.

| How people reach the server | Apps below a path | Apps that have to be on `/` |
| --- | --- | --- |
| **One shared address**, such as Tailscale Funnel | No limit, when the app supports a base path (`basePath` in Next.js) or only has relative links | **One:** the route on `/` |
| **Only an IP address** | The same | **One:** the route on `/` |
| **Your own domain**, through Cloudflare Tunnel or pointing to a public IP address | The same | **No limit.** Each gets an address of its own, without a change to the app |

- Does a page show without its styles, or do its buttons do nothing? Then the app has to be on `/`.
- Run a Next.js app with `next build` and `next start`. In development (`next dev`) its buttons do nothing on another address than
  `localhost`, until that address is in `allowedDevOrigins`.
- Tailscale Funnel only has the ports 443, 8443 and 10000, so a port for each app does not solve it.
- An IP address alone has no names to give to apps. Point a domain to it.
- The dashboard can stay on Tailscale Funnel while the apps use your domain.

Set up your domain once under **Settings > Server > Domain for apps**. From then on a new route starts on **Its own address**.
Routes that you have already stay as they are.

## A look around

### Set up in three steps

`setup.sh` prints a link to this wizard. Everything in it can be changed later in Settings.

| 1. Your account | 2. The address | 3. Who gets in |
| :---: | :---: | :---: |
| ![Making the admin account](./docs/images/setup-account.png) | ![Choosing a domain, the IP address or a tunnel, with the command to copy](./docs/images/setup-address.png) | ![Choosing who can open new routes](./docs/images/setup-security.png) |

### Add an app, or give it another name

| Add a route | Rename it |
| :---: | :---: |
| ![The form with a name, where the app runs, its web address and who can open it](./docs/images/add-route.png) | ![Changing the name, with a redirect from the old address](./docs/images/rename.png) |
| A name and the port where the app runs are enough. **Test connection** tells if the app answers. | The old address can lead to the new one, so links keep working. |

**How it works** explains routes with your own addresses:

![The guide: how a route works, the two kinds of address, and which one to pick](./docs/images/how-it-works.png)

### Share the work, and reach more than web apps

| Several servers that take turns | A TCP or UDP service |
| --- | --- |
| ![A route with three servers, and the choice to keep each visitor on the same one](./docs/images/load-balancing.png) | ![A new TCP service with its public port, the firewall note and the IP addresses that may connect](./docs/images/tcp-udp.png) |

### Settings for one app

| Who can open it | Advanced, with help for each setting |
| --- | --- |
| ![Only some people: the accounts that can open one app](./docs/images/only-some-people.png) | ![The Advanced settings of a route, with the help for one of them open](./docs/images/advanced.png) |

### Protect apps that have no sign-in

| Sign in first | Extra safe |
| :---: | :---: |
| ![The sign-in page a visitor sees](./docs/images/sign-in.png) | ![The question for the password before the first change](./docs/images/password-check.png) |
| Visitors of an app with **Require login** come here first, then go on to the app. | The first change in a tab asks for your password, so no app can change routes in your name. |

### Keep an overview

| Accounts | Activity |
| :---: | :---: |
| ![The list of accounts](./docs/images/accounts.png) | ![The log of who changed what](./docs/images/activity.png) |
| Admins manage, visitors only open apps. New people get a link to choose a password. | Who changed which route, setting or account, and who signed in. |

### Everything in one place

![Settings: the address, defaults for routes and signing in](./docs/images/settings.png)

### Also on your phone

<p align="center">
  <img src="./docs/images/phone-routes.png" width="280" alt="The routes on a phone">
  &nbsp;&nbsp;
  <img src="./docs/images/phone-add-route.png" width="280" alt="Adding a route on a phone">
</p>

## What it does

- **As many routes as you want.** Add, change, turn off or delete them. No Nginx files to edit.
- **An address of its own** for an app that does not work below a path: `shop.example.com`, with [your own domain](#which-address-suits-your-apps).
- **Rename an address** in one step. The old one can redirect to the new one.
- **Any backend:** this server, your network or a container, over `http` or `https`. WebSocket and streaming work without a setting.
- **Choose who can open each app:**

  | Access | Who gets in | For |
  | --- | --- | --- |
  | **Require login** (default) | People with an account on the dashboard, or only the ones you pick | Apps without a sign-in of their own |
  | **Password** | Anyone with the username and password of that route | Sharing, scripts |
  | **Public** | Everyone | Apps with their own sign-in, or meant to be public |

- **Per route:** a base path for the app, the largest upload, timeouts, buffering, extra headers, and an end time ("open for 2 hours").
- **Pick a running app:** a new route offers the ports on this server where a web app answers.
- **Know when an app stops:** admins hear it in the dashboard, and again when it answers.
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

## How it works

### The parts

Everything comes in through Nginx. The dashboard only tells it where to go.

```mermaid
flowchart LR
  V([Visitor]) -->|https| T["Domain, IP address<br/>or tunnel"]
  T --> N{{Nginx}}
  N -->|/shop/| A["Shop<br/>localhost:4001"]
  N -->|/camera/| B["Camera<br/>192.168.1.20:8080"]
  N -->|/portslash| D["Dashboard<br/>Next.js"]
  D --- P[("PostgreSQL<br/>accounts, activity")]
  D -->|unix socket| C["portslash-ctl"]
  C --> R[("routes.json<br/>the routes")]
  C -->|writes and tests| N
```

- `/etc/portslash/routes.json` holds the routes, and the Nginx settings are made from it.
- The dashboard has no root rights. It sends requests to `portslash-ctl`, a small program that checks everything again.
- The dashboard is down? The routes keep working, because Nginx does not need it. Only apps with "Require login" stay closed.

### When someone opens an app

```mermaid
flowchart TD
  O([Opens /camera/]) --> Q{Who can open it?}
  Q -->|Public| APP([The app])
  Q -->|Password| W{"Right username<br/>and password?"}
  W -->|Yes| APP
  W -->|No| W2[Asks again]
  Q -->|Require login| L{Signed in?}
  L -->|Yes| APP
  L -->|No| S[Sign-in page] -->|Signs in| APP
```

### When you change a route

Nginx tests every change first. A change it refuses is undone, so one mistake never takes the other apps down.

```mermaid
sequenceDiagram
  actor You
  participant D as Dashboard
  participant C as portslash-ctl
  participant N as Nginx
  You->>D: Add /shop to localhost:4001
  D->>D: Admin? Password given in this tab?
  D->>C: The new route
  C->>C: Checks the name and the backend
  C->>N: New settings, and test them
  alt Nginx accepts them
    C->>N: Reload, the other apps keep running
    C-->>You: The address works
  else Nginx refuses them
    C->>C: Puts the old settings back
    C-->>You: What is wrong
  end
```

### From the terminal

The same rules, also when the dashboard is down:

```bash
sudo portslash add shop 4001              # ask to sign in, the default
sudo portslash add preview 3000 --public --for 2h
sudo portslash rename shop store
sudo portslash apps-domain example.com    # once, for apps with an address of their own
sudo portslash add wiki 4002 --own-address   # https://wiki.example.com/
sudo portslash edit shop --also 4011,4012    # three copies take turns
sudo portslash service-add db 15432 --to 5432 --allow 203.0.113.5   # TCP or UDP
sudo portslash list
sudo portslash status                     # is everything running?
portslash --version
sudo portslash reset-admin you@example.com
```

More: [the proxy](./docs/ai/proxy.md).

## Questions people ask

### Can it balance the load over several servers?

Yes. Give a web route up to 10 servers: they take turns, and when one stops the others take over. You can keep each
visitor on the same one.

### Can it pass on TCP or UDP, such as a database or DNS?

Yes. Choose **Other service** when you add one: a public port, its servers, and the IP addresses that can connect. There
is no sign-in and no web address for it, and a Cloudflare Tunnel does not carry it. With `ufw`, portslash opens and
closes the port itself; a firewall of your cloud or router you open yourself. An installation from before this needs
`sudo ./setup.sh` once.

### Is there a web GUI for Nginx?

Yes, portslash is one for the reverse proxy part of Nginx: you add, change and turn off routes in the browser, and it writes
and tests the Nginx settings. It is not an editor for your own Nginx config files. Sites that are in Nginx already stay as
they are.

### Is it an alternative to Nginx Proxy Manager?

It can be. portslash is installed directly on Debian or Ubuntu, without Docker, and can put apps below a path as well as on
a subdomain. It also passes on TCP and UDP, to the IP addresses that you choose.

### Can I use it without a domain or a public IP address?

Yes. Point a tunnel such as Tailscale Funnel to it, or use the IP address in your own network. Apps are then below a path.

### Can I add a login to an app that has none?

Yes. **Require login** asks visitors to sign in first, and **Only some people** limits it to the accounts you pick, and **Password** asks for a username and password of that route.

## Status

| Part | State |
| --- | --- |
| Core: routes, Nginx settings, access, the `portslash` command | Done |
| Dashboard: routes, activity, accounts, settings, sign-in for apps | Done |
| `setup.sh` and the wizard at `/portslash/setup` | Done |
| An address of its own for an app, on your domain | Done |
| Several servers behind a route, and TCP and UDP | Done |
| Only chosen people can open a route | Done |
| Guest links with an end time, uptime history | Later |

The plan and the reasons are in [the spec](./docs/specs/portslash/SPEC.md).

## Security

- **Only add apps you trust.** All routes below a path share one address, so in the browser they are not isolated from each other. An app can read what the dashboard shows to the person who is signed in. An app with an address of its own cannot.
- An app cannot change routes with the session of an admin: the first change in each tab asks for the password, and the proof stays in that tab.
- Apps never receive the cookies of the dashboard. An app with "Require login" gets the email address of the visitor in `X-Portslash-User`, and a visitor cannot fake it.
- When the dashboard is down, apps with "Require login" stay closed.
- An app that listens on all addresses can be reached around the proxy. The dashboard warns about it: let the app listen on `127.0.0.1`.
- Passwords are hashed with Argon2id, and sign-in is rate limited. Two-factor sign-in is available.
- Found a weak spot? See [SECURITY.md](./SECURITY.md).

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

What it does, with pictures: [features](./features/README.md).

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

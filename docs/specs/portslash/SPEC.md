---
title: "portslash"
slug: "portslash"
status: implementing
created: "2026-12-27"
updated: "2026-12-28"
owner: ""
---

# portslash

What this product is and must do. Phases 1 and 2 are built, see §10 and §15. Changes between drafts are in §16.

## 1. Summary

**portslash** is a dashboard for an **Nginx** reverse proxy. Enter a name and the address of a backend, and that backend gets its own address:

```
localhost:4001        →  https://example.com/shop/
192.168.1.20:8080     →  https://example.com/camera/   (sign-in required)
```

- **As many routes as you want**, each added with the same form of three fields.
- **One address for everything:** apps at `/name/`, the dashboard at `/portslash`.
- **Tied to Nginx only.** How visitors reach Nginx (a domain, a public IP, Tailscale Funnel, any other tunnel) is separate, and can change without touching a route.
- **Auth wrapper:** the dashboard's sign-in can protect a backend that has none.
- **One command to install:** `setup.sh`, then `/portslash/setup` in the browser.

## 2. Problem

- Every new backend means editing Nginx by hand, testing and reloading.
- Many internal tools have no sign-in, but still have to be reachable from outside.
- Nginx Proxy Manager and Caddy already cover the general case well. portslash only earns its place by being **simpler**, with an auth wrapper that needs no separate sign-in service.

**Users:** a developer or admin with one server, and the small team that opens the apps on it.

## 3. Principles: simple first

1. The form for a new route asks only for **name, backend and who can open it**. Everything else is under "Advanced" and has a default.
2. `setup.sh` asks nothing. Every choice is in the wizard.
3. Each thing is set in one place. The wizard and Settings use the same forms.
4. Users do not need to know Nginx. An error says what is wrong and how to fix it.
5. Everything is in English: interface, scripts, CLI, errors, documents and code comments.
6. A feature that adds a required field to the main form is refused.

An app with an address of its own, on a domain for apps, has [its own spec](../own-address/SPEC.md).

**Not goals:** load balancing, several servers, WAF, traffic charts, starting or stopping backends, TCP/UDP proxying, a free-form Nginx editor, managing tunnel software.

Load balancing, several servers and TCP/UDP were added after version 0.1.0: see [their spec](../load-balancing/SPEC.md).

## 4. Main flows

**Install**
```
sudo ./setup.sh
  → installs the packages, starts the services
  → prints:  https://<server-IP>/portslash/setup?token=...
Open it in a browser → 3 steps → Dashboard
```
For a remote server without a public IP, `setup.sh` also prints an `ssh -L` command to open the wizard from your own computer.

**Add a route:** Add route → `shop`, `localhost:4001`, "Require login" → Save → copy the address.

**Open a protected route:** visitor opens `/shop/` → portslash sign-in → back to the page they asked for.

## 5. Requirements

### 5.1 Routes (first page of the dashboard)

| ID | Feature | Detail |
| --- | --- | --- |
| R1 | **List** | Name, address (copy button), backend, access, backend up or down. With search, so hundreds of routes stay easy to use. |
| R2 | **Add** | Name, backend, access. "Test backend" checks whether it answers. A backend that is down can still be saved, with a warning. |
| R3 | **Manage the backend** | Change the backend at any time; the public address stays the same. It can be on `localhost`, the LAN or in a container, over `http` or `https`. |
| R4 | **Rename the endpoint** | `/shop` → `/store` in one step, with all settings kept. "Redirect the old address" is on by default. |
| R5 | **Turn off / delete** | A route that is off keeps its settings. Delete asks for confirmation. |
| R6 | **Advanced** | Keep prefix (for apps with a `basePath`), upload limit, timeout, expiry ("open for 2 hours"). |
| R7 | **Detected apps** | Web apps running on this server without a route. One click fills in the form. Nothing is published without that click. |
| R8 | **App stops** | Admins hear it in the bell, and on devices with push, after two checks a minute apart without an answer, and again when it answers. Also an app that is down when the dashboard starts, once. |

WebSocket and streaming work without a setting. Names: small letters, numbers and dashes, 40 characters at most. `/` can be a route too; until then it leads to `/portslash`. Only the name `portslash` is reserved.

### 5.2 Access per route (auth wrapper)

| Choice | Meaning |
| --- | --- |
| **Require login** (default) | Visitors sign in with a dashboard account. Already signed in: they go straight through. For backends without a sign-in. |
| **Password** | One username and password for this route (basic auth). For quick sharing, or for scripts. |
| **Public** | Anyone. For backends with their own sign-in, or that are meant to be public. The form shows a warning. |

- Two roles: **Admin** manages everything, **Visitor** only opens "Require login" routes. Admins create accounts; public sign-up is off.
- Every account opens a "Require login" route, unless the route names who may: [access per person](../access-per-person/SPEC.md).
- The backend receives `X-Portslash-User` with the email address, if it wants to use it.

### 5.3 `setup.sh`

| ID | Requirement |
| --- | --- |
| S1 | Debian 12+ and Ubuntu 22.04+. Installs what is missing: Nginx, PostgreSQL, Node.js 26, Python 3, `openssl`, certbot. |
| S2 | Creates the system user, database, secrets, a temporary certificate and the systemd services. Builds the dashboard. |
| S3 | **Asks nothing.** If another program uses port 443, it takes a free one and prints it. |
| S4 | Safe to run again: continues an interrupted install, or updates to a new version and keeps routes and settings. |
| S5 | Leaves other sites in the same Nginx alone. |
| S6 | `setup.sh --uninstall` removes portslash. Routes and database only go with `--purge`. |

It grew from the install script of the template, whose questions moved to the wizard.

### 5.4 `/portslash/setup`

| Step | Content | Default |
| --- | --- | --- |
| 1. Admin account | Email and password | (required) |
| 2. Address | How people reach this server (§5.5) | Server IP |
| 3. Security | Access for new routes, two-factor | Require login |

- It only opens with the **one-time token** from `setup.sh`. Without it, whoever opens the address first could become the admin.
- After the last step the dashboard opens, on the list of routes.
- When finished, `/portslash/setup` leads to Settings and cannot be used again.

### 5.5 Address: how people reach this server

In the wizard, and later in Settings → Address. Nginx always works the same way, whatever is chosen here: visitors who come directly use `:443`, and a tunnel forwards to `127.0.0.1:8080`. Both lead to the same apps and dashboard.

| Choice | What portslash does |
| --- | --- |
| **I have a domain** | Checks DNS, gets a Let's Encrypt certificate and renews it. |
| **Use the server's IP** (public or LAN) | Uses a self-signed certificate. Explains the browser warning. |
| **Use a tunnel** (no public IP or domain needed) | Shows one command to copy, asks for the address it gave you, and tests it. |

| Tunnel | Needs | Instruction shown |
| --- | --- | --- |
| **Tailscale Funnel** (suggested without a domain) | Tailscale account | `tailscale funnel --bg 8080` |
| **Cloudflare Tunnel** (suggested with a domain) | Cloudflare account, domain on Cloudflare | Point a hostname to `http://localhost:8080` |
| **Cloudflare Quick Tunnel** | Nothing | `cloudflared tunnel --url http://localhost:8080`. For trying only: the address is random and changes. |
| **ngrok** | ngrok account | `ngrok http 8080` |
| **Other** (frp, Pangolin, zrok, ...) | | Forward to `localhost:8080` |

The port shown is the one `setup.sh` chose. portslash does not install tunnel programs, run these commands or store their tokens. Every kind of access works with every tunnel.

### 5.6 Settings

**Everything in the wizard can be changed here**, plus:
- **Accounts:** add, remove, change role, reset password, two-factor and passkeys.
- **Route defaults:** access, upload limit, timeout.
- **Email (SMTP), optional.** Without it, an admin resets passwords in the dashboard or with the CLI.
- **Backup:** export and import all routes as one file.

A wrong address could lock the admin out. A new one must be opened and confirmed within **2 minutes**, otherwise the old one comes back by itself. Passkeys belong to a hostname, so people are told to add theirs again.

### 5.7 CLI

For recovery and automation, with the same rules as the dashboard:
`portslash add | list | edit | rename | on | off | remove | status | address | reset-admin | wizard-link`

## 6. Architecture

```
Visitor ── direct, or through any tunnel ──► Nginx
                                               ├─ /shop/            → localhost:4001
                                               ├─ /camera/          → [signed in?] → 192.168.1.20:8080
                                               └─ /portslash   → 127.0.0.1:3000 (Next.js)

Dashboard ──(unix socket, JSON)──► portslash-ctl (root)
                                     1. check the input
                                     2. write /etc/portslash/routes.json
                                     3. generate the Nginx config, nginx -t
                                     4. reload, or put the old one back
```

| Decision | Reason |
| --- | --- |
| **`routes.json` is the source of truth**; the Nginx config is generated from it | Easy to back up and move. PostgreSQL only holds accounts, sessions and activity. |
| **`portslash-ctl` over a unix socket**, not `sudo` | The wrapper's service runs with `NoNewPrivileges=true`, which blocks `sudo`, and that protection is worth keeping. systemd starts `portslash-ctl` only when it is called, so no root service keeps running. |
| **The dashboard is at `/portslash`**, on the same address as the apps | One address, one certificate, one tunnel command, and one sign-in for everything. The price is in §7. |
| **PostgreSQL stays** | The wrapper depends on it, and `setup.sh` installs it. |

### Auth wrapper

1. Nginx asks the dashboard with `auth_request`: is this visitor signed in?
2. Yes: the request goes to the backend, with every portslash cookie **removed**.
3. No: a page goes to `/portslash/open/<where the visitor was going>`, which asks to sign in and sends them on; an API request gets `401`.

It uses the dashboard session itself, which works because everything is on one address.

**Tested** with a real Nginx and a stand-in dashboard, in `services/proxy/test_proxy.py`, and by hand with the real dashboard.

| Test | Result |
| --- | --- |
| Browser, not signed in | `302` to sign-in |
| API request, not signed in | `401` |
| Signed in, GET and POST | Reaches the backend |
| portslash cookies | Do not reach the backend; other cookies stay |
| Forged `X-Portslash-User` from a visitor | Overwritten or removed |
| Dashboard down | "Require login" routes show "Sign-in is not available right now" (`503`), "Public" routes keep working |

- **Data:** new model `EmailConfig`, the mail server of Settings. Routes are in `routes.json`.
- **Start:** new, because routes are not rows in the database.

## 7. Security

| Risk | Answer |
| --- | --- |
| **A proxied app misuses the admin's session.** Apps and dashboard share one address, so JavaScript of any app can send requests to `/portslash` as the signed-in admin. | The first change in a dashboard tab asks for the **password** again (not a passkey: an app could register one of its own). The proof stays in the memory of that tab, not in a cookie, so an app cannot use it. The dashboard also refuses to be framed or controlled by another page. |
| **An app takes over dashboard pages with a service worker** | Nginx only lets an app register one for its own `/name/`, and never for a route on `/`. |
| **An app steals a session** | portslash cookies are removed before a request reaches the backend. |
| **Apps are not isolated from each other.** All `/name/` routes share one address in the browser. | A limit of slash routes, stated in the README: **only add apps you trust**. An app could still read what the dashboard shows, and see other apps as the visitor. [An address of its own](../own-address/SPEC.md) solves it. |
| **Going around the auth wrapper** through `IP:4001` | The dashboard warns when a local backend listens on all addresses, and suggests `127.0.0.1` or a firewall. |
| **Someone else takes the wizard** | One-time token, and the wizard closes when finished. |
| **The admin password is read on the network** | HTTPS from the first page, even with a temporary certificate. |
| **Nginx config injection** | Name and backend are checked in the dashboard **and** in `portslash-ctl`. There is no free-form config field. |
| **A visitor fakes their IP** | `X-Forwarded-For` is only trusted on the local tunnel port. On the public port Nginx sets it itself, because sign-in limits count on it. |
| **A route to internal cloud services** | Link-local addresses (`169.254.0.0/16`) and portslash's own ports are refused as a backend. |

The wizard strongly suggests two-factor for the admin, but does not force it.

## 8. Changes to the wrapper

Base: [`alterbytedev/portslash-nginx-proxy`](https://github.com/alterbytedev/portslash-nginx-proxy), which started as a copy of the `alterbyte-saas-kit` template, MIT.

**Removed**
- Home: `src/app/home/`, `src/components/home/`, `src/config/home.ts`, `src/config/home-features.ts`, `tests/component/home.test.tsx`, and what refers to them in `site.ts`, `nav.ts`, `sitemap.ts`, `auth-page-layout.tsx`, tests and documents.
- Sample pages: `npm run samples:remove`.
- Not used here: payments, survey, the Python service, messages of other systems, background tasks, and **tenants with their tables, roles, invitations and activity log**. Kept, they were a second kind of role behind the two of §5.2, and a menu that nobody needs.

**Changed**
- Everything moves under `/portslash` with the `basePath` setting of Next.js, and opens on the list of routes. Addresses that are written out in the code (requests from the browser, sign-in, emails) have to follow.
- Three menu entries: **Routes**, **Activity** (who changed what, and when), **Settings**.
- Admin is `superAdmin` of the template. Everyone else is a Visitor.
- An admin always gets the link for a new account or password on the screen, because many servers send no email.
- The site address is read from `.env` at the start, so changing it restarts the dashboard through `portslash-ctl`.

**Added:** Routes, `/portslash/setup`, Settings, the session check and the password check before changes.

## 9. Repository

Everything is in this repository, as an extension of the template it started from.

```
setup.sh            # installs, updates, removes
services/proxy/     # the core: rules for routes, Nginx settings, CLI, portslash-ctl, systemd units
src/                # the dashboard
```

The core is Python without packages: it is on every Debian and Ubuntu, and checks addresses and writes files more safely than Bash. How it works: [proxy.md](../../ai/proxy.md).

## 10. Phases

| Phase | Content | Done when |
| --- | --- | --- |
| **1. Core** (done) | `routes.json`, `portslash-ctl`, CLI, auth wrapper in Nginx | Add, edit, rename and remove work from the terminal; a refused config always rolls back |
| **2. Dashboard and install** (built) | Wrapper without Home, Routes, sign-in, `setup.sh`, wizard, Settings, Address with tunnel instructions | Everything in §11 passes on a clean server |
| **3. After real use** | Subdomain per route (built, see [its spec](../own-address/SPEC.md)), access per person | Only if someone needs it |

**This server:** the `syafatools` route and Funnel move over after phase 2 passes on a test server. `expose` keeps running until then, and its config is backed up first.

## 11. Acceptance criteria

| ID | Check |
| --- | --- |
| AC-1 | On clean Debian and Ubuntu, `sudo ./setup.sh` finishes without a question and prints the wizard address. |
| AC-2 | With the server IP, from the wizard to a first working route takes less than 3 minutes, without a terminal. |
| AC-3 | `/portslash/setup` is refused without the token, and cannot be used after it is finished. |
| AC-4 | Every field in the wizard can be changed in Settings. |
| AC-5 | A new route works within 5 seconds. |
| AC-6 | Renaming `/shop` to `/store` keeps all settings, and `/shop/a` leads to `/store/a`. |
| AC-7 | Changing a backend does not change the public address. |
| AC-8 | "Require login" passes every test in §6 with the real dashboard. |
| AC-9 | With 500 routes, the list opens within 1 second and a change still works within 5 seconds. |
| AC-10 | A config that Nginx refuses does not disturb other routes. |
| AC-11 | A wrong address in Settings is undone within 2 minutes. |
| AC-12 | Everything works on a server without Tailscale. |
| AC-13 | With Tailscale Funnel, the one command shown and the address are enough for all three kinds of access. |
| AC-14 | Changing the address keeps every route, and never makes a "Require login" route public. |
| AC-15 | Code from a proxied app cannot change a route with the admin's session (automatic test). |
| AC-16 | Nothing is left of Home or the samples, and `npm run check` passes. |

## 12. Risks

| Risk | Answer |
| --- | --- |
| Some apps do not work under `/name/` (broken CSS or links) | "Keep prefix" and a hint about `basePath`. Else [an address of its own](../own-address/SPEC.md). |
| The wrapper is heavy for a simple tool (a build needs about 2.5 GB of memory) | `setup.sh` adds swap when needed. If that is not enough, offer a ready-made build. |
| Nginx Proxy Manager exists and is mature | Compete on simplicity and the built-in auth wrapper, not on the number of features. |

## 13. Success

- Used for every backend on this server for 30 days, without editing Nginx by hand.
- Three other people install it with only the README.

## 14. Open questions

1. The domain and trademark "portslash" have not been checked.

## 15. Next step

Use it on this server, and see what is missing. R7 and R8 are built: a new route offers the ports where a web app answers, and `watchApps` tells the admins.

## 16. Changes between drafts

- **Draft 7:** the tenant tables go too, and everything that rested on them. The wizard has three steps: the fourth was only a summary.
- **Draft 6:** `/proxy-settings` becomes `/portslash`, and the wizard moves under it: `/portslash/setup`.
- **Draft 5:** the dashboard moves from its own port to `/proxy-settings`. One port and one tunnel command; no separate ticket any more; a password check before changes.
- **Draft 4:** in English. Tunnels are instructions only, no longer modules that portslash installs and manages; the separate tunnel phase is gone.
- **Draft 3:** a choice of domain, IP or tunnel. A separate ticket for the auth wrapper instead of a shared cookie.
- **Draft 2:** tied to Nginx instead of Funnel; any backend instead of only `localhost`; "Require login" as the default; renaming; `setup.sh`, wizard and Settings; the dashboard on its own port; a unix socket instead of `sudo`.

## 17. Sources for tunnel limits

Checked 27 Dec 2026: [Tailscale Funnel](https://tailscale.com/docs/features/tailscale-funnel), [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) (200 requests at once, no SSE), [ngrok free plan](https://ngrok.com/docs/pricing-limits/free-plan-limits) (one domain).

---
title: "An address of its own for an app"
slug: "own-address"
status: done
created: "2026-12-28"
updated: "2026-12-28"
owner: ""
---

# An address of its own for an app

## Problem / outcome

Every route is below a path: `https://host/setuptest/`. An app that thinks it is on `/` breaks there: Next.js without
`basePath` asks for `/_next/...` without `/setuptest`, gets 404, and its JavaScript does not run.

With **its own address** the app is at `https://setuptest.example.com/`, on the root, without a change to the app. As many as
you want, on the internet, without a port in the address. Without a domain for apps, below a path stays the default. It replaces the idea of a port per
app: Tailscale Funnel only has three ports.

## Scope & non-goals

**In scope**

- A domain for apps, set once under Settings. It can differ from the address of the dashboard, which stays where it is.
- Path or own address per route, in the dashboard and the terminal, and changing it later.
- Two ways to bring the domain here: a Cloudflare Tunnel, or DNS that points to the public IP address of this server.
- Access, expiry, on and off, rename with redirect, list, activity and backup, as for a path.
- The limits of each way, in `README.md` and in Settings.

**Non-goals (explicit)**

- Ports per app, and changes to Tailscale.
- portslash that installs or runs `cloudflared`, or keeps its keys. It shows the commands.
- More than one domain for apps. A name chosen apart from the name of the route.

## Users & scenarios

| Actor | Scenario |
|-------|----------|
| Admin | Once: Settings, "Domain for apps", `example.com`, follows the steps, Test, Save |
| Admin | Add route, `setuptest`, `10001`, "Its own address", Save. Copies `https://setuptest.example.com/` |
| Admin | `portslash add setuptest 10001 --own-address`, and back with `portslash edit setuptest --below-path` |
| Visitor | Opens `https://setuptest.example.com/a`, signs in on the dashboard, and is back on `/a` |

## Functional requirements

| ID | Requirement |
|----|-------------|
| FR-1 | A route is below a path or has its own address, `https://<name>.<domain for apps>/`. Routes that exist do not change. In the dashboard a new route starts on its own address when there is a domain for apps, because that works with almost any app. In the terminal below a path stays the default |
| FR-2 | Without a domain for apps the choice is off, with a link to Settings |
| FR-3 | A name that leads somewhere else, such as `blog`, or a tunnel that does not run, gives a warning after saving. Nothing breaks: DNS that exists wins. Seen by asking the address itself, because behind Cloudflare DNS looks the same for every name. The names `portslash` and that of the dashboard are refused |
| FR-4 | The app gets the path as typed, `Host` is its own name, cookies are not rewritten. WebSocket works |
| FR-5 | `login`, `password` and `public` do the same as for a path |
| FR-6 | No app gets a cookie that starts with `portslash.`, also on a WebSocket, nor a forged `X-Portslash-User` |
| FR-7 | Renaming changes the address, and the old one can redirect, as now. Off or expired: 404 |
| FR-8 | A name below the domain that is no route: 404. Never the dashboard |
| FR-9 | Changing or removing the domain while routes use it is refused, with their names |
| FR-10 | List, Apps, copy, activity and terminal show the full address. A backup keeps the choice |
| FR-11 | `README.md` and Settings show the limits below, in the same words |

## The limits, as people read them

| How people reach the server | Apps below a path, `/shop/` | Apps that must be on `/` |
| --- | --- | --- |
| **One shared address**, such as Tailscale Funnel or an ngrok address | No limit. The app must support a base path (such as `basePath` in Next.js) or use relative links | One: the route on `/` |
| **An IP address only** | The same | One: the route on `/` |
| **Your own domain**, through Cloudflare Tunnel or pointing to a public IP address | The same | **No limit.** Each app gets an address such as `shop.example.com`, and does not change |

> Tailscale Funnel also has just three ports (443, 8443 and 10000), so a port for each app does not solve it. An IP address alone
> has no names to give to apps: point a domain to it.

## How it works

```text
https://setuptest.example.com -> Cloudflare Tunnel, or port 443 here -> Nginx (access, cookies) -> the app
https://<dashboard>/portslash -> as now
```

| Way | Set up once | Certificate |
| --- | --- | --- |
| **Cloudflare Tunnel** | Domain on Cloudflare. One tunnel, `*.example.com` to `http://localhost:<tunnel port>` | From Cloudflare, for one level: `a.example.com`, not `a.b.example.com` |
| **Public IP address** | An `A` record `*.example.com` to this server, ports 80 and 443 open | Let's Encrypt, one per app, asked when the route is added |

DNS records that exist, such as the one of a blog, win over `*` and do not change.

### Signing in

The cookie of the dashboard belongs to another name, so browsers do not send it to the app. A cookie for the whole domain is
no answer: other sites on it, such as a blog, would get it. So:

1. Nginx sends a visitor who is not signed in to `/.portslash/start` on the address of the app. It sets a cookie with a random value and goes to the dashboard.
2. The dashboard asks to sign in when needed. It goes back with a ticket: signed, for this app, this random value and 60 seconds.
3. `/.portslash/enter` checks it and sets `__Host-portslash.app`, for this address only. The gate accepts it as long as the session on the dashboard exists.

Signing out on the dashboard closes every app at once. `/.portslash/` belongs to portslash on these addresses.

## Acceptance criteria

`P`: `npm run test:proxy`, a real Nginx. `U`: unit test. `H`: by hand, on this server.

| ID | Criterion | How |
|----|-----------|-----|
| AC-1 | An older `routes.json` loads, and Nginx settings of path routes stay the same | P |
| AC-2 | A Next.js app without `basePath` opens on its address, a button works, no request gives 404 | H |
| AC-3 | Two apps are open in two tabs, and both survive a refresh | H |
| AC-4 | A WebSocket works, for `public`, and for `login` only when signed in | P, H |
| AC-5 | `login`: to sign in and back to the same page. After signing out on the dashboard the app is closed | P, U, H |
| AC-6 | A ticket is refused for another app, another browser, after 60 seconds and when changed. No redirect to another site | U |
| AC-7 | No `portslash.` cookie and no forged `X-Portslash-User` reach the app. Its own cookies do | P |
| AC-8 | Dashboard down: `login` closed, `public` works | P |
| AC-9 | An unknown name gives 404, also for `/portslash` | P |
| AC-10 | A name that leads somewhere else gives a warning | P, H |
| AC-11 | Off, expired, rename with redirect, path to own address and back | P |
| AC-12 | With a public IP address: a certificate per app, and a failed one changes nothing | P |
| AC-13 | Everything in the dashboard and in the terminal, with the full address | U, H |
| AC-14 | The limits are in `README.md` and in Settings | U, H |
| AC-15 | `tailscale serve status --json` and the blog are the same before and after | H |

## Technical approach (this repo)

- **Data:** none in the database. `routes.json`: setting `apps_domain`, and `own_address` per route
- **Core:** `services/proxy/routes.py`, `nginx.py` (a server block per app, and one for `*.domain` that answers 404), `address.py` (certificate, asking whether a name leads here), `portslash`
- **Validation:** `src/lib/validation/route.ts`, `src/lib/validation/server.ts`
- **Services:** `proxy.service.ts`, `gate.ts`, new `src/lib/server/app-ticket.ts`
- **API:** `src/app/api/gate/route.ts`, new `src/app/api/app/` (gate, start, enter) and `src/app/open-app`
- **UI:** `RoutePanel.tsx`, `RouteTable.tsx`, `AppList.tsx`, new `AppsDomainSettings.tsx` in `src/components/dashboard/server`
- **Start:** from the path routes in `services/proxy/nginx.py`, and `AddressSettings.tsx` for the setting

## Security & access

- **Auth / roles:** admins (`platform:site`) change, with the password check that is there. Visitors open apps
- **Ownership / IDOR:** none, routes belong to the server
- **Secrets / PII:** a ticket is in an address for a moment: short, for one browser, never logged. The key of `cloudflared` on this server can change tunnels and DNS of the domain. portslash never reads it
- **Better than a path:** each app is an origin of its own, so it cannot read the dashboard or other apps
- **The address of the visitor:** behind Cloudflare, the last one in `X-Forwarded-For`, because a visitor can make up the ones before. Tried through the real tunnel

## Observability / errors

- **User-visible errors:** at the field, as in FR-9. A warning as in FR-3
- **Logging:** the activity log, with the full address

## Definition of done

- [ ] Spec `status` updated (`implementing` → `done` when merged).
- [ ] `npm run check` passes.
- [ ] Acceptance criteria **AC-*** satisfied or explicitly deferred in spec with reason.
- [ ] Tests added/updated for non-trivial logic (see `docs/ai/quality.md`).

---
title: "Load Balancing"
slug: "load-balancing"
status: done
created: "2027-01-01"
updated: "2027-01-01"
owner: ""
---

# Load Balancing

## Problem / outcome

A route points at one server. When that server stops, the app is gone, and a second copy of it cannot share the work.
Databases, DNS, syslog and game servers cannot go through portslash at all. Done: an admin gives one address several
servers, for a web app (HTTP) and for another service (TCP or UDP), and the form shows only what fits the choice.

## Scope & non-goals

**In scope**

- Up to 10 servers behind one web route, and behind one TCP or UDP service.
- A first question in the form, "What are you sharing?": **Web app** or **Other service (TCP or UDP)**. The rest of the form follows.
- For TCP and UDP: the port that people connect to, its servers, and which IP addresses can connect.
- In the list: how many servers answer, such as "2 of 3 running".

**Non-goals (explicit)**

- Weights, spare servers, and checks of a path on a timer (Nginx without a subscription has none).
- TLS for TCP, choosing a service by its domain name, and sign-in for TCP or UDP.
- Carrying TCP or UDP through a Cloudflare Tunnel.
- Opening ports in a firewall of a cloud or a router, or in `firewalld`: the form says how.

## Users & scenarios

| Actor | Scenario |
|-------|----------|
| Admin | Adds `localhost:4002` to the shop, so two copies share the work |
| Admin | Chooses "Other service", TCP, port 5432, two database servers, and the office IP address |
| Visitor | Opens the web app and does not notice that one server stopped |
| Program | Connects to `server-ip:5432` from an allowed IP address |

## Functional requirements

| ID | Requirement |
|----|-------------|
| FR-1 | A web route keeps more servers besides its first one, at most 10 in all, all `http` or all `https`. A route with one server behaves as before |
| FR-2 | Servers take turns. "Keep each visitor on the same server" is a choice, by the address of the visitor, also behind a tunnel |
| FR-3 | A server that fails is left out for 10 seconds and the others answer. A request that changes something is not sent twice |
| FR-4 | A TCP or UDP service has a name, a protocol (TCP, UDP or both), a public port, 1 to 10 servers with a port, and on or off |
| FR-5 | A public port that portslash or another program uses, and 22, 80 and 443, are refused at the field. So is a server that is a port of portslash or the public port of a service |
| FR-6 | "Who can connect" is **Only these IP addresses** (chosen at first, at least one address or range) or **Anyone**, with a warning |
| FR-7 | Choosing TCP or UDP hides the web address, base path, sign-in and web limits, and shows the address to connect to, such as `203.0.113.5:5432` |
| FR-8 | `setup.sh` installs the Nginx module for TCP and UDP. Without it the choice says to run `setup.sh` again |
| FR-9 | The `portslash` command can do the same, and a backup with import keeps it |
| FR-10 | The admins hear when a server stops answering, and when it is back. UDP says "Cannot be checked" |
| FR-11 | Where Nginx runs without root, the form says the lowest port, and a lower one is refused at the field |
| FR-12 | With `ufw` on, portslash opens the port for the same addresses as the service, and closes it on delete, off, change and uninstall. It only removes rules that it added |
| FR-13 | The form says which firewall it found, what portslash does, what is left to do, and how to check |

## Acceptance criteria

| ID | Criterion |
|----|-----------|
| AC-1 | Two servers each get requests; with one stopped, all are answered by the other |
| AC-2 | A route from before this feature gives the same Nginx settings in what it does |
| AC-3 | TCP and UDP reach the servers through a real Nginx; an IP address that is not allowed gets nothing |
| AC-4 | A used or forbidden port and an address with `;`, a quote, a space or a line break are refused, and nothing changes |
| AC-5 | A login, own address and people list work on a route with several servers as on one |
| AC-6 | A new admin can add either kind with a keyboard or a phone, without seeing a field that does not apply |
| AC-7 | A rule that was in `ufw` before stays; one of portslash goes with its service |

## Technical approach (this repo)

- **Data:** none. `routes.json` gets `more` on a route and a list `services` for TCP and UDP.
- **Proxy:** `routes.py` checks, `backends.py` reads addresses, `nginx.py` writes an `upstream` per route. TCP and UDP go
  to a second file with a `stream` block, included at the top level of Nginx by a file in `modules-enabled`. Both files
  are tested and put back together.
- **Firewall:** `firewall.py` finds it and changes `ufw`. What it added is in `routes.json`.
- **Validation:** `src/lib/validation/route.ts`, and `service.ts` for TCP and UDP.
- **Services:** `proxy.service.ts`, `app-watch.service.ts`.
- **API:** none new.
- **UI:** `RoutePanel.tsx`, `RouteTable.tsx`, `RouteGuide.tsx`. TCP and UDP have their own short table below the web routes.
- **Start:** the Add route panel and the routes table.

## Security & access

- **Auth / roles:** only admins (`platform:site`), checked on the server.
- **Ownership / IDOR:** routes and services belong to the server, not to a person.
- **Exposure:** a TCP or UDP service opens a port to the network with no sign-in of portslash, so it starts on "Only
  these IP addresses" and the activity log says who changed it.
- **Secrets / PII:** none new.

## Observability / errors

- **User-visible errors:** at the field. Nginx refusing the settings changes nothing.
- **Logging:** changes in the activity log, not each connection.

## Definition of done

- [x] Stage 1: web apps with several servers (FR-1 to FR-3, AC-1, AC-2, AC-5).
- [x] Stage 2: TCP and UDP (FR-4 to FR-10, AC-3, AC-4, AC-6).
- [x] `npm run check` and `npm run test:proxy` pass, and `setup.sh` was tried in a container with systemd.

## Open questions

None. Agreed: TCP and UDP are reached by `IP address or name:port`, "Only these IP addresses" is chosen at first, and
the work is done in two stages, web apps first.

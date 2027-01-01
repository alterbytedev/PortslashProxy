---
read_when: Routes, Nginx settings, the portslash command, who may open a backend, anything in services/proxy
---

# The proxy

What it must do and why: [the spec](../specs/portslash/SPEC.md). `services/proxy` is a program of its own, in Python
without packages. It is the only thing that writes Nginx settings, and works when the dashboard is down.

## Where things live

| File | Holds |
| --- | --- |
| `routes.py` | Every rule for a route: names, access, renaming, expiry. `change` gives a new state, or a `Problem` |
| `backends.py` | Reading the address of a backend, looking it up, refusing internal ones, seeing if it answers, finding the web apps that run here (`running_apps`) |
| `nginx.py` | The Nginx settings, made from the state |
| `firewall.py` | Which firewall the server has, the lowest port that Nginx can take, and the `ufw` rules of the services. It only removes rules that are in `state["firewall"]` |
| `streams.py` | The rules for TCP and UDP services: ports, servers, which IP addresses can connect |
| `address.py` | How people reach the server: its IP address, a domain with a certificate, or a tunnel. A new one goes away after two minutes unless it is opened |
| `wizard.py` | The key of `/portslash/setup`, saved as a hash |
| `store.py` | `handle`: one request, one answer. Locks, tests with `nginx -t`, reloads, and goes back when that fails |
| `test_apps.py` | Apps with an address of their own: a server block each (`write_app` in `nginx.py`), and `*.domain` that answers 404 |
| `ctl.py` | One line of JSON in, one out. systemd starts it as root for the dashboard, on `/run/portslash.sock` |
| `portslash` | The same requests, from the terminal |

## Rules

- `/etc/portslash/routes.json` is the truth. The Nginx file is made from it: never read it back, never edit it. The database holds no routes.
- Check a value in `routes.py` or `backends.py`, once, before it is in the state. `nginx.py` puts it in the settings without looking. Use `re.fullmatch`: `$` also accepts a line break.
- A route has its first server in `backend` and the others in `more`; `routes.servers(route)` is all of them. With several,
  `nginx.py` writes an `upstream`, and `localhost` becomes `127.0.0.1` there. With one, there is none.
- TCP and UDP are in `/etc/portslash/stream.conf`, not in the file of the web routes: a `stream` block stands next to
  `http`. Nginx reads it through `/etc/nginx/modules-enabled/90-portslash-stream.conf`, which `setup.sh` writes. Without
  that file there are no services. A service is open to anyone only when the request says `anyone`, never by an empty list.
- A service never leads to a port of portslash (the tunnel port believes `X-Forwarded-For`) nor, on this machine, to a
  public port of a service, which would go round in circles. `streams.check_targets` refuses both.
- Extra headers of a route (`headers`) come from a person and end up in the Nginx settings: only `routes.read_headers`
  decides what may pass. One `proxy_set_header` in a `location` drops all from above it, so `nginx.write_headers` writes
  ours again next to them. Any other `proxy_set_header` in a `location` needs the same.
- `connect_timeout`, `buffering`, `request_buffering` and `headers` write nothing at their defaults.
- Nginx gets IP addresses, never names: it does not start when one name is unknown. `tick` follows a name that moves.
- An app never gets a cookie that starts with `portslash.`, nor an `X-Portslash-User` that a visitor sent. The cookies of the dashboard need that prefix.
- A route that needs a sign-in is closed when the dashboard does not answer. Never open.
- A route with `people` only lets those accounts and admins in. `nginx.py` names them to the gate in `X-Portslash-Only`,
  which the visitor cannot send along. The Nginx file has those addresses, so only root reads it.
- Secrets never go in an answer (`for_people`) or an argument of a command. Only `export`, the backup, has the passwords of routes, scrambled.
- Only the port of the tunnel believes `X-Forwarded-For`. It listens on `127.0.0.1`. An app with an address of its own only gets the last one in it: a visitor can make up the ones before.
- An app with an address of its own never shares a cookie with the dashboard, and no cookie is for the whole domain: other sites on it would get it. `/.portslash/` on its address is ours. Unknown names answer 404, never the dashboard.
- DNS cannot tell whether a name leads here: behind Cloudflare all look the same. `leads_here` in `address.py` asks the address itself.
- The proxy tells the dashboard its address: it writes `APP_URL` in the settings of the dashboard and starts it again. Nothing else in there is changed.
- A setting that came later gets a default in `routes.START`, so an older `routes.json` still loads.

## In the dashboard

| File | Holds |
| --- | --- |
| `src/lib/server/services/proxy.service.ts` | The requests to `ctl.py`. The only file that opens the socket (`PROXY_SOCKET`). A `Problem` becomes a `RuleError` with the field of the form |
| `src/lib/server/route-actions.ts`, `src/components/dashboard/routes/` | The page Routes, on `/dashboard`. Who has `platform:site` manages routes, others see the apps they can open. `RouteOverview.tsx` shows the defaults and the latest activity below the routes. `DownAppModal.tsx`, behind **See why** in the list, draws where the way to a silent app breaks, and what to check. `RouteGuide.tsx` explains the kinds of address to people who are new: change it with the form. On the screen a backend is "Where the app runs", and `keep_prefix` is "My app has a base path" |
| `src/lib/server/services/app-watch.service.ts` | `watchApps`, a timed job of every minute: tells the admins when an app stops answering, and when it is back. After a restart, the newest notification about an app says whether the admins heard already |
| `/api/routes/running` | For admins: the ports without a route where a web app answers, to pick one in the form of a new route |
| `src/lib/server/server-actions.ts`, `src/components/dashboard/server/` | The page Server: address, defaults, email, backup |
| `src/lib/server/server-id.ts` | `SERVER_ID`, which `/api/health` shows: how "Test address" sees that a tunnel leads to this server and not to another |
| `src/lib/server/setup-actions.ts`, `src/app/setup/` | The wizard, see [backend.md](./backend.md#the-wizard) |
| `src/lib/route-access.ts` | `canOpen`: whether an account gets in. For the gate and the list of apps of a visitor |
| `/api/routes/people` | For admins: the accounts to pick from, for "Only some people" |
| `src/lib/server/gate.ts` | `getVisitor`: who may open an app that needs a sign-in. For the gate and `/open` alike, or visitors go round in circles. `getAppVisitor` is the same on the address of an app |
| `src/lib/server/app-ticket.ts` | Signing in on the address of an app: random value, ticket, cookie. See [the spec](../specs/own-address/SPEC.md#signing-in) |
| `src/lib/route-address.ts` | Where people open a route. Never put an address together somewhere else |

The dashboard checks a form only to help people. The rules stay in Python.

## What Nginx expects of the dashboard

| Address | Answer |
| --- | --- |
| `/portslash/api/gate` | `204` with `X-Portslash-User` when the visitor is signed in, else `401`, or `403` when the account is not in `X-Portslash-Only`, which Nginx shows as a page. For every request of a protected app, so it has to be fast. Nginx sends only the cookie and the host: with a header such as `RSC` of an app, Next.js answers with a redirect |
| `/portslash/open/<path>` | Asks to sign in when needed, then sends the visitor to `/<path>` on this address, never to another site |
| `/portslash/api/app/gate`, `start`, `enter` | The same for an app with an address of its own, which comes in as `Host`. Visitors see them as `/.portslash/` |
| `/portslash/open-app` | Signs in when needed, and gives a ticket for one app that is there |

## Test

`npm run test:proxy` starts a real Nginx on ports of its own, without root, and leaves the one of this computer alone.
`test_proxy.py` is about routes and access, `test_address.py` about addresses, the wizard and backups, `test_apps.py` about apps with an address of their own. The tests that send TCP and UDP through Nginx are skipped without
its stream module (`libnginx-mod-stream`); certbot is replaced by a script there.
A new rule for access gets a test there that tries to get around it.

`setup.sh` puts these files in `/usr/local/lib/portslash`. Try a change of `setup.sh` in a container with systemd, never on a
server that is in use.

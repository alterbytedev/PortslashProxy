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
| `backends.py` | Reading the address of a backend, looking it up, refusing internal ones, seeing if it answers |
| `nginx.py` | The Nginx settings, made from the state |
| `address.py` | How people reach the server: its IP address, a domain with a certificate, or a tunnel. A new one goes away after two minutes unless it is opened |
| `wizard.py` | The key of `/portslash/setup`, saved as a hash |
| `store.py` | `handle`: one request, one answer. Locks, tests with `nginx -t`, reloads, and goes back when that fails |
| `ctl.py` | One line of JSON in, one out. systemd starts it as root for the dashboard, on `/run/portslash.sock` |
| `portslash` | The same requests, from the terminal |

## Rules

- `/etc/portslash/routes.json` is the truth. The Nginx file is made from it: never read it back, never edit it. The database holds no routes.
- Check a value in `routes.py` or `backends.py`, once, before it is in the state. `nginx.py` puts it in the settings without looking. Use `re.fullmatch`: `$` also accepts a line break.
- Nginx gets IP addresses, never names: it does not start when one name is unknown. `tick` follows a name that moves.
- An app never gets a cookie that starts with `portslash.`, nor an `X-Portslash-User` that a visitor sent. The cookies of the dashboard need that prefix.
- A route that needs a sign-in is closed when the dashboard does not answer. Never open.
- Secrets never go in an answer (`for_people`) or an argument of a command. Only `export`, the backup, has the passwords of routes, scrambled.
- Only the port of the tunnel believes `X-Forwarded-For`. It listens on `127.0.0.1`.
- The proxy tells the dashboard its address: it writes `APP_URL` in the settings of the dashboard and starts it again. Nothing else in there is changed.
- A setting that came later gets a default in `routes.START`, so an older `routes.json` still loads.

## In the dashboard

| File | Holds |
| --- | --- |
| `src/lib/server/services/proxy.service.ts` | The requests to `ctl.py`. The only file that opens the socket (`PROXY_SOCKET`). A `Problem` becomes a `RuleError` with the field of the form |
| `src/lib/server/route-actions.ts`, `src/components/dashboard/routes/` | The page Routes, on `/dashboard`. Who has `platform:site` manages routes, others see the apps they can open |
| `src/lib/server/server-actions.ts`, `src/components/dashboard/server/` | The page Server: address, defaults, email, backup |
| `src/lib/server/server-id.ts` | `SERVER_ID`, which `/api/health` shows: how "Test address" sees that a tunnel leads to this server and not to another |
| `src/lib/server/setup-actions.ts`, `src/app/setup/` | The wizard, see [backend.md](./backend.md#the-wizard) |
| `src/lib/server/gate.ts` | `getVisitor`: who may open an app that needs a sign-in. For the gate and `/open` alike, or visitors go round in circles |

The dashboard checks a form only to help people. The rules stay in Python.

## What Nginx expects of the dashboard

| Address | Answer |
| --- | --- |
| `/portslash/api/gate` | `204` with `X-Portslash-User` when the visitor is signed in, else `401`. For every request of a protected app, so it has to be fast |
| `/portslash/open/<path>` | Asks to sign in when needed, then sends the visitor to `/<path>` on this address, never to another site |

## Test

`npm run test:proxy` starts a real Nginx on ports of its own, without root, and leaves the one of this computer alone.
`test_proxy.py` is about routes and access, `test_address.py` about addresses, the wizard and backups; certbot is replaced by a script there.
A new rule for access gets a test there that tries to get around it.

`setup.sh` puts these files in `/usr/local/lib/portslash`. Try a change of `setup.sh` in a container with systemd, never on a
server that is in use.

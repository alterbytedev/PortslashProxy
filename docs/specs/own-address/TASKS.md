# An address of its own for an app: tasks

The work of [SPEC.md](./SPEC.md), in pieces that one session can finish. Do one with the skill `next-task`.
How to split: [features.md](../../ai/features.md#2-tasks).

## [x] 1. The tunnel of this server is proven

- **Proves:** AC-15, and that the way works at all
- **Do:** The owner approves `cloudflared tunnel login`. One tunnel `portslash`, `*.<domain>` to a test page on `127.0.0.1`. A WebSocket and `CF-Connecting-IP` through it. The blog still opens. Later the tunnel goes to the tunnel port of Nginx
- **Not in this task:** code in this repository
- **Check:** the test page opens from outside

## [x] 2. Own addresses in Nginx, `public` and `password` (strong model)

- **Proves:** AC-1, AC-4, AC-7, AC-9, AC-10, AC-11
- **Do:** `apps_domain` and `own_address` with their rules, the server blocks, and `login` closed with 503 until task 3
- **Change:** `services/proxy/routes.py`, `nginx.py`, `address.py`, `test_proxy.py`
- **Copy from:** `write_route` and `write_config`
- **Read:** [The proxy: rules](../../ai/proxy.md#rules)
- **Check:** `npm run test:proxy`

## [x] 3. Signing in on another address (strong model)

- **Proves:** AC-5, AC-6, AC-8
- **Do:** The three steps of [Signing in](./SPEC.md#signing-in)
- **Change:** `src/lib/server/app-ticket.ts` (new), `src/lib/server/gate.ts`, the new routes, `services/proxy/nginx.py`, tests of both
- **Copy from:** `src/lib/server/password-proof.ts` for signing, `src/app/open/[[...path]]/route.ts`
- **Read:** [What Nginx expects](../../ai/proxy.md#what-nginx-expects-of-the-dashboard)
- **Check:** `npx vitest run tests/unit/gate.test.ts && npm run test:proxy`

## [x] 4. Certificates for a public IP address, and the terminal

- **Proves:** AC-12, AC-13 for the terminal
- **Do:** `ask_certificate` per app, `--own-address`, `--below-path`, `portslash apps-domain example.com`, the list
- **Change:** `services/proxy/address.py`, `store.py`, `portslash`, `test_address.py`
- **Copy from:** `set_address` in `store.py`
- **Read:** [The proxy: test](../../ai/proxy.md#test)
- **Check:** `npm run test:proxy`

## [x] 5. The dashboard: Settings with the limits, and routes

- **Proves:** AC-13, AC-14
- **Do:** "Domain for apps" below Address, with the steps of both ways, Test, and the table of [the limits](./SPEC.md#the-limits-as-people-read-them). In the route panel "Below this address" and "Its own address". One function for the address of a route
- **Change:** `AppsDomainSettings.tsx` (new), `RoutePanel.tsx`, `RouteTable.tsx`, `AppList.tsx`, the schemas, services and actions behind them
- **Copy from:** `AddressSettings.tsx`, and "Who can open it" in `RoutePanel.tsx`
- **Read:** [forms.md](../../ai/forms.md), [usability.md](../../ai/usability.md)
- **Check:** `PAGES=/dashboard/platform/server npx playwright test pages`

## [x] 6. README, guides, and the real thing

- **Proves:** AC-2, AC-3, AC-14, AC-15 and every other `AC-*` row
- **Do:** The limits near the top of `README.md`, after Install. `docs/guide/deployment.md`, `docs/ai/proxy.md`, the portslash spec (subdomains are no longer "later"). Then a real Next.js app without `basePath` on this server
- **Read:** [After every change](../../ai/documentation.md#after-every-change)
- **Check:** `npm run check`

## Notes for the next task

- Checked 28 Dec 2026: the DNS of the owner's domain is at Cloudflare, has no `*` record yet, and `cloudflared` is installed here without any tunnel.
- The tunnel `portslash` and the record `*` exist since 28 Dec 2026. Page and WebSocket work through it, and 12 other names answered the same before and after.
- `tests/unit` shares modules between files, so everything about the gate is in `gate.test.ts`: two files with their own stand-ins break each other.

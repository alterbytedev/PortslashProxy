# Getting started

## Run it on your computer

On Ubuntu and Debian one script does it all, see the [README](../../README.md#start-on-your-computer).
`scripts/install-dev.sh` keeps your `.env` and your data when you run it again, also after a restart of the
computer.

### By hand

On a Mac, install [Node.js 26](https://nodejs.org) and
[Docker Desktop](https://www.docker.com/products/docker-desktop/), and begin at step 2.

1. Git, Node.js 26, Docker and screen:

   ```bash
   sudo apt-get update && sudo apt-get install -y git curl openssl screen build-essential
   curl -fsSL https://deb.nodesource.com/setup_26.x | sudo bash -
   sudo apt-get install -y nodejs
   curl -fsSL https://get.docker.com | sudo sh
   ```

2. The code:

   ```bash
   git clone https://github.com/alterbytedev/portslash-nginx-proxy.git
   cd portslash-nginx-proxy
   ```

3. Your settings. These work as they are: `cp env.development .env`
4. PostgreSQL, on port 54329 as `.env` says: `sudo docker compose up -d --wait db`
5. Packages, tables and start:

   ```bash
   npm install
   npm run db:setup
   npm run dev -- --hostname 127.0.0.1
   ```

Open http://localhost:3000 and sign in with `admin@admin.com` / `admin123`. The address `127.0.0.1` keeps others
out, because everyone can read that password here. In the background instead:
`screen -dmS alterbyte npm run dev -- --hostname 127.0.0.1`.

### Good to know

- **Set up already?** `./scripts/dev-ready.sh` does only what is missing, with the
  throwaway settings of `env.development`.
- **Settings first.** `npm install` reads `.env`, so make that file before it.
- **PostgreSQL of your own?** Put its address in `DATABASE_URL`. The script then leaves Docker out.
- **Port 54329 in use?** Change `DB_PORT` in `.env`, and the port in `DATABASE_URL`.

## Settings

Set these in `.env` on your computer, and [where the site runs](./deployment.md) when you deploy.
The app checks them when it starts and names any that are missing.

| Variable | Needed | What it is |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Address of the PostgreSQL database |
| `BETTER_AUTH_SECRET` | Yes | Secret that signs sessions and email links, at least 32 characters. The example text is refused. Changing it signs everyone out |
| `APP_URL` | On a server | Public address, without a slash at the end. portslash changes it itself when you choose another address |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | No | An admin without the wizard. Made by a build when there is none |
| `BETTER_AUTH_URL` | No | Only if sign-in runs on another address than `APP_URL` |
| `DATABASE_DIRECT_URL` | With a pooler | Address of the same database without PgBouncer between, for migrations and live updates. Not needed for Neon |
| `DATABASE_POOL_MAX` | No | Most database connections of one server, `10` when left out. See [Several servers](./several-servers.md) |
| `CRON_ENABLED` | No | `true` by default: timed jobs run in this server, see [Timed jobs](./developer-guide.md#timed-jobs). `false` on all but one server when several run the app |
| `CRON_SECRET` | On Vercel | Lets Vercel start the timed jobs. Make one with `openssl rand -hex 32` |
| `DB_PORT` | No | Only on your computer: port of the PostgreSQL in Docker, `5432` when left out |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | For email | Usually filled in under Settings, Server, which wins over these. While developing without them, emails are printed in the terminal. `SMTP_FROM` is the sender, on a domain that your mail service has verified |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` | For files | Cloudflare R2 storage |
| `R2_PUBLIC_URL` | No | Public address of the bucket |
| `SSO_NAME`, `SSO_ISSUER`, `SSO_CLIENT_ID`, `SSO_CLIENT_SECRET`, `SSO_LOGIN_URL`, `SSO_PUBLIC_KEY`, `SSO_JWKS_URL` | For single sign-on | Which ones, and what to do in the other website: [Single sign-on](./single-sign-on.md) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | For push notifications | All three or none. Keys: `npx web-push generate-vapid-keys`. `VAPID_SUBJECT` is who to contact, as `mailto:you@example.com` or an `https://` address. `setup.sh` makes all three on a server |
| `PROXY_SOCKET` | No | Where `portslash-ctl` listens, `/run/portslash.sock` when left out. The dashboard changes routes through it |

## Commands

| Command | Does |
| --- | --- |
| `npm run dev` | Starts the app for development |
| `npm run security:audit` | Scans packages, Node.js and secrets for the skill `security-audit`. `--deep` and `--url`: [Security audit](../../README.md#security-audit) |
| `npm run build` | Updates the database, creates the admin, builds for production |
| `npm run start` | Starts the built app |
| `npm run check` | The automatic tests, before a push |
| `npm run e2e:smoke` | The main way through the app in a real browser, as GitHub runs it |
| `npm run smoke https://your-site` | A look at a running site after a deployment, without signing in |
| `npm run check:full` | All tests and a production build, before a new version goes online. Takes about 11 minutes |
| `npm run lint`, `npm run typecheck` | Code style, types |
| `npm run audit:check` | Fails on a high or critical security problem in a package. Exceptions are in `scripts/audit.mjs`, with a reason and an end date |
| `npm test`, `npm run test:e2e` | Tests, see [Testing](./testing.md) |
| `npm run test:proxy` | Tests of routes and Nginx, see [Testing](./testing.md) |
| `npm run speed` | Measures every page and function, see [Testing](./testing.md#speed) |
| `npm run compare <file>` | Compares ways to write something, see [Testing](./testing.md) |
| `npm run db:setup` | Creates tables and the local admin |
| `npm run db:generate`, `npm run db:push`, `npm run db:seed` | The Prisma client, a quick try of a schema change without a migration, and only the admin |
| `npm run db:deploy` | Applies new migrations, part of `npm run build` |
| `npm run db:migrate` | Makes a migration after you change `prisma/schema.prisma` |
| `npm run docs:sync` | Updates the list of AI rule files in `AGENTS.md`, and the copy of the [skills](./ai-agents.md#skills) for Claude |
| `npm run generate:spec <name>` | New [feature spec](../specs/README.md), with a file for its tasks |

## Go online

On a server, with `setup.sh`: [On your server](./deployment.md).

## Problems

| Problem | Try |
| --- | --- |
| Cannot connect to the database | Is PostgreSQL running, and is `DATABASE_URL` right? Hosted databases often need `?sslmode=require` |
| Build stops with `P1002` and "advisory lock" | Another build is changing the same database right now. Deploy again when it is done |
| `P3005` or "We need to reset" on your computer | The database was made without migrations, by an older `db:setup` or `db:push`. `npx prisma migrate reset` starts again and **deletes your local data** |
| "Invalid environment variables" | Set the ones it lists in `.env` |
| Sign-in fails on a deployed site | Do you use the address that `sudo portslash status` shows? |
| Admin password is lost | `sudo portslash reset-admin you@example.com` |
| "Too many attempts" | Wait 15 minutes, or empty the `RateLimit` table in your local database |
| Port 3000 is in use | Is it this app, in the background? `screen -ls`. Otherwise `npm run dev -- -p 3001` |
| `argon2` does not install | Install build tools: `build-essential` on Ubuntu, Xcode tools on macOS |
| No email arrives | While developing, look in the terminal. On a server: **Settings > Server > Email**, send a test, and look under **Errors**. "Domain is not verified" is about the sender |
| Links in emails lead to `localhost` | Choose the address under **Settings > Server** |
| "Something went wrong" in the app | Search the error ID under **Errors**, see [Errors](./errors.md) |

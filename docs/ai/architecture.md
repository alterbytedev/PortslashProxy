---
read_when: Finding where something lives, adding files, types or data access
---

# Architecture

Next.js 16 App Router, React 19, TypeScript (strict), PostgreSQL with Prisma 7,
Better Auth, Tailwind 4 with shadcn/ui on Base UI, TanStack Query, Vitest, Playwright.

The dashboard of portslash. It manages routes in Nginx through [the proxy](./proxy.md), a program of its own. The database
holds accounts, sessions, settings of the dashboard and the activity, never the routes.

There are two kinds of accounts. An **admin** (`User.superAdmin`) manages everything. A **visitor** opens the apps that ask to
sign in, and their own account. See [backend.md](./backend.md).

## Where things live

| Path | Holds |
| --- | --- |
| `src/app/` | Pages, layouts, route handlers |
| `src/app/dashboard/<feature>/` | One signed-in feature per folder |
| `src/app/api/` | Route handlers: `health`, `auth/[...all]`, `errors`, `notifications`, `cron/[job]`, `analytics/vitals`, `openapi.json`, `gate` (for Nginx), `routes/status`, `platform/`, `sso/logout`, yours |
| `src/components/ui/` | Generic parts, exported from `index.ts`; charts in `ui/charts`, text editors in `ui/editor` |
| `src/components/layout/` | Page frame: `Page`, `ContentSection`, `SettingsSection`, sidebar, navbar, `QuickSearch` (Ctrl+K), `Notifications` (the bell) |
| `src/components/auth/`, `providers/` | Parts of the sign-in pages, and what wraps the whole app |
| `src/components/dashboard/` | Parts of one feature: `routes/` for the proxy, `server/` for the settings that the wizard also uses, `platform/` for accounts, activity and errors. `components/setup/` is the wizard |
| `src/config/` | `env.ts` (checked settings), `nav.ts` (every dashboard page with its permissions), `site.ts`, `auth-paths.ts`, `sso.ts` (the other website people can come from), `cron.ts` (timed jobs), `tunnels.ts` (the tunnels it shows a command for), `api-docs.ts` (routes in the API document), `base-path.ts` (where the dashboard is) |
| `src/hooks/` | `useServerAction`, `useAutoSave`, `useServerTable`, `useInfiniteList`, `useLiveUpdates`, `useRefreshList`, `useCrudList`, `useToday`, `useDismissed` (closed for good, in this browser), and for layout `useMediaQuery` and `useElementWidth` |
| `src/lib/server/` | Server-only code |
| `src/lib/server/services/` | Business logic and database queries |
| `src/lib/validation/` | Zod schemas and the types made from them |
| `src/lib/forms.ts` | `parseForm` and `ActionResult`, for browser and server |
| `src/lib/dates.ts` | Days as text (`Day`): `addDays`, `addMonths`, `toDay`, names of days and months |
| `src/lib/files.ts`, `csv.ts`, `upload.ts` | Size and kind of a file, `parseCsv` and `downloadCsv`, `uploadFile` with progress |
| `src/lib/rich-text.ts` | What text with formatting can hold, and `getPlainText` |
| `src/lib/reorder.ts` | `moveItem`, for a list or board after a card moved |
| `src/lib/i18n/` | The texts in two languages |
| `src/lib/rbac.ts` | Who may do what, read from `nav.ts` |
| `src/generated/prisma/` | Generated. Never edit |
| `prisma/` | `schema.prisma`, migrations, seed |
| `src/instrumentation.ts`, `src/instrumentation-client.ts` | Catch errors for the error log |
| `scripts/build-app.ts` | Builds, and packs source maps for the error log |
| `setup.sh`, `scripts/install-dev.sh` | Set up a server and every new version on it, or a computer for development |
| `scripts/reset-admin.ts` | What `portslash reset-admin` runs |
| `src/middleware.ts` | Has to stand next to `app`, or it does not run while developing. Sign-in redirect for `/dashboard`, CORS for `/api` |
| `next.config.ts` | Security headers for every page |
| `services/proxy/` | Routes and Nginx, a program of its own, see [proxy.md](./proxy.md) |
| `tests/unit`, `tests/component`, `tests/e2e` | Tests |

## Flow

```text
page or server action or route handler   checks access, checks input
  -> service in src/lib/server/services  decides and queries
    -> prisma from src/lib/server/prisma
```

- Pages, actions and handlers stay thin. Rules and queries go in services.
- `src/lib/server/prisma.ts` is the only Prisma client. Never create another.
- Start every new file in `src/lib/server` with `import "server-only";`. Files with server actions start with `"use server";` instead.
- Read settings from `env` in `src/config/env.ts`, not `process.env`. Add a new setting there and in `.env.example`.

## Server and client

- Client code gets data as props from a page, from a server action, or from an API route through the hooks.
- Components and hooks may import server actions, nothing else from `@/lib/server`. ESLint blocks the modules listed in `eslint.config.mjs` (add a new service there) and `server-only` stops the build for the rest. Fetch in the page and pass props.
- `@/lib/rbac` is safe in client code. Who is signed in is only known on the server.

## Types and data

- Input types come from Zod: `z.infer<typeof schema>`. Entity types come from Prisma: `Prisma.ProjectGetPayload<object>`. Do not write either by hand.
- Avoid `any` and `!`. Use `unknown` and narrow it.
- IDs are `String @id @default(cuid())`. Models have `createdAt` and `updatedAt`.

| Type | Place |
| --- | --- |
| Entity, form or API input | `src/lib/validation/<resource>.ts` |
| Shared, not from the database | `src/lib/types.ts` |
| API response wrapper | `src/lib/api-types.ts` |
| Component props | The component's file |

Keep files under about 250 lines. Split by purpose, not by length alone.

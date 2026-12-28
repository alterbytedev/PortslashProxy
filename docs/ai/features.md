---
read_when: A new feature, with or without its own table
---

# Building a feature

## 1. Spec

Write a spec first for new tables, APIs, dashboard areas or flows with several
steps. Skip it for fixes, text and small changes.

- `npm run generate:spec <slug>` creates `SPEC.md` and `TASKS.md` in `docs/specs/<slug>`. Asked for a spec? Always
  start with this command, also for something small. Never write the file by hand.
- The **Start** line names the page or part that the new one is copied from.
- `tests/unit/specs.test.ts` fails `npm run check` on a new table that no spec names, and on a spec that is not filled in.
- No spec and not a small change: draft it, then agree on scope with the user before touching `prisma/schema.prisma`.
- Build only what the spec says. If the scope changes, change the spec first.
- Each `AC-*` row is one thing to build and to check. Map tests to them.
- Set `status` and `updated` as you go: `draft`, `ready`, `implementing`, `done`.

## 2. Tasks

A spec that needs more than one session gets tasks, in `TASKS.md` next to it. The model that wrote the
spec makes them, because it knows the whole. Each one can then be done in a new session with little to
read, also by a smaller model.

- **Size:** one thing that works when it is done, and at most five files changed by hand.
- **Order:** the table with its service first, then the list, then one task for each other thing. The last task looks at the whole and finishes the documents.
- **Decide everything here:** names, texts, permissions, what happens when it fails. "Handle errors well" is not a task; "a number that exists shows `This number is used already.` at the field" is.
- **Point, do not copy:** the path of the closest example, and a link to one heading of `docs/ai`. Open both first: a task that says "in the menu of the row" where the example has buttons costs more than it saves.
- **Check:** one command that takes seconds and fails before the task is done.
- Does a task touch sign-in, permissions or the proxy? Write "strong model" next to its title.

## 3. The order

Copy from what is there: `src/app/dashboard/platform/users` is a long list with a panel to add and one with details,
`src/components/dashboard/routes` a list of the proxy, `src/components/dashboard/server` a page of settings.
Do it in this order, so types exist before they are used.

| Step | Where | Notes |
| --- | --- | --- |
| 1. Model | `prisma/schema.prisma` | `userId` when it belongs to a person, see [backend.md](./backend.md#rows-of-a-person). [Change the database](./backend.md#change-the-database) |
| 2. Validation | `src/lib/validation/<resource>.ts` | Zod schema, inferred types |
| 3. Service | `src/lib/server/services/<resource>.service.ts` | All queries. List it in `forbiddenServerOnlyImports` in `eslint.config.mjs` |
| 4. Menu and permissions | `src/config/nav.ts` | The menu follows. See [backend.md](./backend.md) |
| 5. Action or route | `src/lib/server/<resource>-actions.ts` for forms and buttons, `src/app/api/<resources>/` for a list with paging | Thin, guarded |
| 6. Page | `src/app/dashboard/<feature>/page.tsx` | Guard, `metadata`, data, then components. See [page-patterns.md](./page-patterns.md) |
| 7. Components | `src/components/dashboard/<feature>/` | Never import from `src/app`. See [components.md](./components.md) and [forms.md](./forms.md) |
| 8. Tests | `tests/unit`, `tests/component`, `tests/speed` | See [quality.md](./quality.md) and [speed.md](./speed.md#add-something-new) |

Skip the steps a feature does not need.

## Features that are not a list of records

| Feature | Shape |
| --- | --- |
| Export | Service builds the data; route returns a `Response` with `Content-Disposition`. Rows already in the browser: `downloadCsv` in `src/lib/csv.ts` |
| Something about routes or Nginx | A rule in `services/proxy` first, see [proxy.md](./proxy.md) |
| Form in steps | One form, `trigger` per step, one action at the end that checks everything again. Save drafts only if the spec asks |
| Work on a timer | A line in `src/config/cron.ts`. Doing it twice does no harm |
| Action on many rows | Check permission, run in one transaction, report how many changed |

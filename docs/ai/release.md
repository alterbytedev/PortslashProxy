---
read_when: Pushing, merging, deploying, a database migration for a live site, a rollback
---

# Release

## Where a change goes

| The app | A change goes |
| --- | --- |
| Has no real users yet | Straight to `main`, when the user says so. A large or risky one still gets a branch and a pull request |
| Has real users | A branch and a pull request. `main` takes it when the checks on GitHub are green |

Push and merge only when the user asked. Before a push to `main`: `npm run check` passes.

GitHub runs `npm run check` and `npm run e2e:smoke` on every push (`.github/workflows/ci.yml`). It does
**not** hold back a deployment: a host that builds every push, such as Vercel, also deploys one that fails
a test. Look at the result on GitHub after a push.

## Database changes

A build runs the new migrations on the database of its environment (`npm run build`). When preview and
production share one database, pushing **any branch** changes the live database: say so before you push.

A migration must work with the version that is still running, and with the one before it after a rollback:

| Change | How |
| --- | --- |
| Add a table, or a column that may be empty or has a default | In one go |
| Rename or remove a column or table, make a column required | In two releases: first add the new and stop using the old, remove it in a later one |

Never change a migration that was pushed. Never run `prisma db push` or `migrate reset` on a live database.

## After a deployment

1. Wait until the host says it is ready.
2. `npm run smoke https://the-address` looks at it without signing in.
3. A change that people see: do it once yourself on the live site, or say that you could not.

## Going back

On Vercel choose the last good deployment under **Deployments** and **Instant Rollback**; on your own server,
see [deployment.md](../guide/deployment.md). This brings back the app, **not the database**, which is why
a migration has to work with the version before it. Then fix the cause and release again: do not leave
`main` and the live site apart.

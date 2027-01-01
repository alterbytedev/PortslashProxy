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
**not** hold back an update: `git pull && sudo ./setup.sh` also takes a version that fails a test. Look at the result on GitHub after a push.

## A version

1. Raise `version` with `npm version 1.1.0 --no-git-tag-version`. The dashboard and `portslash --version` read it.
2. Add what people notice to [CHANGELOG.md](../../CHANGELOG.md), and change the tag in the install commands of the README and [deployment.md](../guide/deployment.md).
3. Run `npm run check:full`, then try `setup.sh` in a container with systemd: new, and over the release before.
4. When the user says so: tag `v1.1.0` on `main`, push the tag, and make the release on GitHub with the changelog text.

## Database changes

`setup.sh` makes a backup first, and the build runs the new migrations while the old version still runs.

A migration must work with the version that is still running, and with the one before it after a rollback:

| Change | How |
| --- | --- |
| Add a table, or a column that may be empty or has a default | In one go |
| Rename or remove a column or table, make a column required | In two releases: first add the new and stop using the old, remove it in a later one |

Never change a migration that was pushed. Never run `prisma db push` or `migrate reset` on a live database.

## After a deployment

1. `sudo portslash status` says that every part runs.
2. `npm run smoke https://the-address` looks at it without signing in.
3. A change that people see: do it once yourself on the live site, or say that you could not.

## Going back

See [deployment.md](../guide/deployment.md). This brings back the app, **not the database**, which is why
a migration has to work with the version before it. Then fix the cause and release again: do not leave
`main` and the live site apart.

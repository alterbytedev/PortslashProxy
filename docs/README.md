# Documentation

## For people

| Guide | Read it to |
| --- | --- |
| [Getting started](./guide/getting-started.md) | Look up a setting or a command, solve problems |
| [On your server](./guide/deployment.md) | Install portslash, choose its address, update it, restore a backup, remove it |
| [Several servers](./guide/several-servers.md) | Run several copies of the dashboard behind a load balancer. portslash itself needs one |
| [Developer guide](./guide/developer-guide.md) | Add pages, data and forms, with code you can copy |
| [Second step and passkeys](./guide/sign-in-security.md) | Ask more at sign-in, and look at the site as someone else |
| [Single sign-on](./guide/single-sign-on.md) | Let people of another website of yours in without a password, and out again |
| [Single sign-on: examples](./guide/single-sign-on-examples.md) | Copy the code for Keycloak, Laravel, WordPress, Next.js or Firebase, or a prompt for all others |
| [Errors](./guide/errors.md) | Find out what went wrong for a user, and let an AI fix it |
| [Testing](./guide/testing.md) | Run the tests and see what they cover |
| [Working with AI agents](./guide/ai-agents.md) | Get good results from Cursor, Codex or Claude |
| [Feature specs](./specs/README.md) | Describe a feature before building it |

## For AI agents

Agents start at [AGENTS.md](../AGENTS.md), which links the rule files in
`docs/ai`. Those files are the rules this project follows, so they are worth
reading for people too, most of all the
[design system](./ai/design-system.md).

## Adding a document

Guides go in `docs/guide` and get a row above. AI rules go in `docs/ai`, and
`npm run docs:sync` lists them in `AGENTS.md`. The test
`tests/unit/docs.test.ts` checks both, and every link.

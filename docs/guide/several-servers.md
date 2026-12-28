# Several servers

One server is enough for most apps. This guide is for when you need more: several copies of the app behind a load balancer.

```text
visitors -> load balancer -> app, app, app, app  -> PgBouncer -> PostgreSQL
                             cron (timed jobs)
```

Every copy is the same. People can go from one to another in the middle of their work, because nothing they need
stays in one copy: sign-ins, limits, tasks and live updates go through PostgreSQL, files are in R2. The load
balancer does not have to keep a visitor on the same copy.

## Try it on your computer

You need Docker and about 2 GB of free memory. The first build takes some minutes.

```bash
docker compose -f docker-compose.scale.yml up -d --build --scale app=4
```

Open http://localhost:8090 and sign in with `admin@admin.com` / `admin123`.

| You want to | Command |
| --- | --- |
| See which copy answers | `docker compose -f docker-compose.scale.yml logs -f loadbalancer` |
| Another number of copies | Run the first command with another number, then `docker compose -f docker-compose.scale.yml restart loadbalancer` |
| Use another port | `SCALE_PORT=9000` before the first command |
| Stop, and delete its database | `docker compose -f docker-compose.scale.yml down -v` |

This file is only for trying: everyone knows its passwords, and the app refuses them on any address but localhost.

## On real servers

| Needed | How |
| --- | --- |
| The same settings everywhere | One `BETTER_AUTH_SECRET` and one image for all copies |
| Enough database connections | See [below](#database-connections) |
| The database is updated once | Run `npm run db:deploy && npx prisma db seed` in one container before the new version starts, and set `MIGRATE_ON_START=false` on all copies. It is a setting of the container: it does not work in a mounted `.env` |
| Timed jobs run once | `CRON_ENABLED=false` on all copies but one |
| The real address of visitors | The load balancer **replaces** `X-Forwarded-For`. One that only adds to it, such as an AWS Application Load Balancer, lets visitors invent an address and get around the limits on sign-in: put Nginx between |
| No visitors for a copy that cannot work | Let the load balancer ask `/api/health/ready`, which answers 503 while the database is out of reach. Restart a copy only when `/api/health` fails: a restart does not repair the database |
| Work can be finished | Give a container that stops 60 seconds. A background task that is cut off waits for **Try again** |

On Vercel all this is done for you, except the database connections: use the pooled address of your database.

### Database connections

Copies × `DATABASE_POOL_MAX` has to stay below `max_connections` of PostgreSQL, which is 100 by default.

| Copies | Set |
| --- | --- |
| Up to 8 | Nothing: each takes 10 at most |
| Up to 18 | `DATABASE_POOL_MAX=5` |
| More | PgBouncer between, in `transaction` mode. `DATABASE_URL` is the address of PgBouncer, `DATABASE_DIRECT_URL` that of the database itself |

Migrations and live updates use the direct address. Live updates take one connection for each copy, only while someone
watches such a page. So keep room for them: 50 copies can need 50, next to those of PgBouncer.

## What was tested

Four copies on one computer with one processor, in December 2026:

| Test | Result |
| --- | --- |
| Sign in once, then open 40 pages | All worked, spread evenly over the four copies |
| Eight browsers watch a live page, two on each copy | All eight got the message |
| One copy killed while pages are opened | 259 requests, none failed |
| One copy stopped neatly while pages are opened | 281 requests, none failed |
| Database stopped, then started again | `/api/health/ready` says so within 3 seconds. Working again after 12 seconds |
| 340 requests with an invented address each, where 120 are allowed | Exactly 120 were let through |

A request that a killed copy was busy with can still fail. More than four copies were not tested, and this says nothing
about how many visitors your servers can take: measure that on the real ones. The database is mostly the first limit.

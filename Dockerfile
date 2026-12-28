# Production image. Only the dashboard: Nginx and the proxy are not in it. For a server: setup.sh
FROM node:26-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# Prisma needs openssl to change the database, and certificates to reach a hosted one.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

FROM base AS build
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
# prisma.config.ts reads this file, and `npm ci` makes the Prisma client.
COPY src/lib/server/database-url.ts ./src/lib/server/
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npm ci
COPY . .
# Settings for the build only; they are not kept in the image. The real ones come when it starts.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build \
    BETTER_AUTH_SECRET=build-only-secret-that-is-at-least-thirty-two-characters \
    APP_URL=http://localhost:3000 \
    npm run build:app

FROM base AS run
ENV NODE_ENV=production PORT=3000
COPY --from=build --chown=node:node /app /app
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s \
  CMD node -e "fetch('http://127.0.0.1:' + process.env.PORT + '/portslash/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
# Every start first updates the database and makes the first admin when there is none.
# With several servers, one does that before the others start: MIGRATE_ON_START=false.
CMD ["sh", "-c", "if [ \"$MIGRATE_ON_START\" != false ]; then npm run db:deploy && npx prisma db seed || exit 1; fi; exec node_modules/.bin/next start -H 0.0.0.0 -p ${PORT}"]

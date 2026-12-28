#!/usr/bin/env bash
# Makes this folder ready to run and test the app. Does only what is missing, so run it at the start of any session.
#
#   ./scripts/dev-ready.sh
#
# Never for a site that is online. More: docs/ai/development.md
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

stop() { printf 'Stopped: %s\n' "$*" >&2; exit 1; }

if [[ ! -f .env ]]; then
  cp env.development .env
  echo "Made .env from env.development"
fi
set -a
# shellcheck disable=SC1091
. ./.env
set +a

if npm ls --depth=0 > /dev/null 2>&1; then
  echo "Packages: ready"
else
  npm ci --no-fund --no-audit
fi

# Whether PostgreSQL answers, also before the database of the app is made.
db_answers() {
  node -e '
    const url = new URL(process.env.DATABASE_URL);
    url.pathname = "/postgres";
    const client = new (require("pg").Client)({ connectionString: url.href, connectionTimeoutMillis: 3000 });
    client.connect().then(() => client.end(), () => process.exit(1));
  ' 2> /dev/null
}

# Right after Docker is installed, a session that was open already is not in the group "docker" yet.
compose() {
  if docker info > /dev/null 2>&1; then docker compose "$@"; else sg docker -c "docker compose $*"; fi
}

start_database() {
  local pattern='^postgresql://postgres:postgres@localhost:([0-9]+)/'
  [[ "$DATABASE_URL" =~ $pattern ]] || stop "the database in .env does not answer. Start it, or take the DATABASE_URL of env.development."
  command -v docker > /dev/null || stop "install Docker first: curl -fsSL https://get.docker.com | sudo sh"
  DB_PORT="${BASH_REMATCH[1]}" compose up -d --wait --quiet-pull db
}

if db_answers; then
  echo "PostgreSQL: ready"
else
  start_database
  echo "PostgreSQL: started"
fi

# This also runs by itself when a session starts: never change a database on another computer that way.
if [[ ! "$DATABASE_URL" =~ @(localhost|127\.0\.0\.1)[:/] ]]; then
  echo "Ready. The database in .env is on another computer, so it was not changed."
  exit 0
fi

# Both take a few seconds and change nothing when all is up to date.
log="$(mktemp)"
trap 'rm -f "$log"' EXIT
{ npx prisma generate && npm run db:setup; } > "$log" 2>&1 || { tail -30 "$log"; stop "the database could not be set up."; }
echo "Database: up to date"

echo "Ready. Start the app with: npm run dev (local admin: see README.md)"

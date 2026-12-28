#!/usr/bin/env bash
# A dev server that always runs, also after a restart, on https for your own devices in Tailscale.
# It shows what is in this folder now, so you can try a change on your phone, also push notifications.
#
#   ./scripts/dev-service.sh           install, or start again after a change of this script
#   ./scripts/dev-service.sh remove    take it away
#
# Only for a development computer. Everyone in your tailnet can open it and knows the password of the local admin.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

NAME=alterbyte-dev
PORT=3100
HTTPS_PORT=3443
UNIT="$HOME/.config/systemd/user/$NAME.service"

stop() { printf 'Stopped: %s\n' "$*" >&2; exit 1; }
as_root() { if [ "$(id -u)" = 0 ]; then "$@"; else sudo "$@"; fi; }

if [[ "${1:-}" == remove ]]; then
  systemctl --user disable --now "$NAME" 2> /dev/null || true
  rm -f "$UNIT" tsconfig.live.json
  rm -rf .next-live
  as_root tailscale serve --https="$HTTPS_PORT" off
  echo "Removed"
  exit 0
fi

command -v tailscale > /dev/null || stop "Tailscale is not installed."
host="$(tailscale status --json | node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(0)).Self.DNSName.replace(/\.$/, ""))')"
[[ -n "$host" ]] || stop "Tailscale is not connected."
url="https://$host:$HTTPS_PORT"

./scripts/dev-ready.sh

# Next.js writes in the file it is given. This one is not in git, so the tree stays clean.
[[ -f tsconfig.live.json ]] || echo '{ "extends": "./tsconfig.json" }' > tsconfig.live.json

mkdir -p "$(dirname "$UNIT")"
cat > "$UNIT" << TEXT
[Unit]
Description=Dev server of alterbyte-saas-kit
After=network-online.target

[Service]
WorkingDirectory=$PWD
Environment=PATH=$(dirname "$(command -v node)"):/usr/local/bin:/usr/bin:/bin
Environment=APP_URL=$url
Environment=DEV_PUBLIC_HOST=$host
Environment=NEXT_DIST_DIR=.next-live
ExecStartPre=$PWD/scripts/dev-ready.sh
ExecStart=$PWD/node_modules/.bin/next dev --hostname 127.0.0.1 --port $PORT
Restart=on-failure
RestartSec=10

[Install]
WantedBy=default.target
TEXT

systemctl --user daemon-reload
systemctl --user enable "$NAME" > /dev/null 2>&1
systemctl --user restart "$NAME"
# So it also runs while nobody is logged in.
loginctl enable-linger "$(id -un)" 2> /dev/null || as_root loginctl enable-linger "$(id -un)"
# "serve" is for the tailnet only. "funnel" would put it on the public internet: never here.
as_root tailscale serve --bg --https="$HTTPS_PORT" "http://127.0.0.1:$PORT" > /dev/null

for _ in $(seq 90); do
  if curl -sf -o /dev/null -m 60 "http://127.0.0.1:$PORT/portslash/api/health"; then
    echo "Ready: $url"
    echo "Logs: journalctl --user -u $NAME -f"
    exit 0
  fi
  sleep 1
done
stop "it does not start. See: journalctl --user -u $NAME"

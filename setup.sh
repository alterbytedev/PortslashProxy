#!/usr/bin/env bash
# Installs portslash on this server, with Debian or Ubuntu. Run it again for a new version.
#
#   sudo ./setup.sh                 install. Asks nothing: every choice is in the wizard it prints at the end
#   git pull && sudo ./setup.sh     a new version. Routes, accounts and settings stay
#   sudo ./setup.sh --uninstall     remove the programs. Routes, accounts and backups stay
#   sudo ./setup.sh --purge         remove everything, also those
#
# Every version is built in a folder of its own. The dashboard only moves to it when the build worked, and goes back
# by itself when the new version does not start. Other sites in the same Nginx are left alone.
# Where everything is: docs/guide/deployment.md.
set -euo pipefail
umask 022

SOURCE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly SOURCE
readonly HOME_DIR=/opt/portslash
readonly ENV_FILE=/opt/portslash/.env
readonly CORE=/usr/local/lib/portslash
readonly COMMAND=/usr/local/bin/portslash
readonly STATE=/etc/portslash/routes.json
readonly UNITS=/etc/systemd/system
RELEASE="/opt/portslash/releases/$(date +%Y%m%d-%H%M%S)"
readonly RELEASE

step() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
note() { printf '\033[1;33m%s\033[0m\n' "$*"; }
stop() { printf '\n\033[1;31mStopped: %s\033[0m\n' "$*" >&2; exit 1; }
has() { command -v "$1" > /dev/null; }
is_busy() { ss -ltnH "sport = :$1" | grep -q .; }
free_port() { local port=$1; while is_busy "$port"; do port=$((port + 1)); done; echo "$port"; }
as_app() { runuser -u portslash -- env HOME="$HOME_DIR/cache" npm_config_progress=false npm_config_update_notifier=false PATH="$HOME_DIR/node/bin:$PATH" "$@"; }
packages() { DEBIAN_FRONTEND=noninteractive apt-get install -yq "$@" > /dev/null; }
# From /, because the user postgres may not look into the folder this was started from.
in_postgres() { (cd / && runuser -u postgres -- psql -v ON_ERROR_STOP=1 -qAt "$@"); }

# --- 1. What the server needs -----------------------------------------------

install_packages() {
  local had_nginx=""
  apt-get update -q > /dev/null
  if has nginx; then had_nginx=1; fi
  packages curl ca-certificates git openssl xz-utils iproute2 build-essential python3 nginx libnginx-mod-stream certbot
  has pg_lsclusters || packages postgresql
  # The welcome page of a new Nginx. A site that was here already is never touched.
  if [ -z "$had_nginx" ]; then rm -f /etc/nginx/sites-enabled/default; fi
  systemctl enable -q nginx
}

add_swap() {
  # A build needs about 2.5 GB. Without it, Linux stops the build halfway.
  local memory
  memory=$(awk '/^(MemTotal|SwapTotal)/ { sum += $2 } END { print int(sum / 1024) }' /proc/meminfo)
  if [ "$memory" -ge 2500 ] || [ -e /swapfile ]; then return 0; fi
  echo "This server has $memory MB of memory. Adding 2 GB of swap for the build, in /swapfile"
  if fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile > /dev/null && swapon /swapfile; then
    echo "/swapfile none swap sw 0 0" >> /etc/fstab
  else
    rm -f /swapfile
    note "Swap could not be added. When the build stops, give this server more memory."
  fi
}

install_node() {
  # A Node.js of its own, so another app here can have another version.
  local cpu file folder base=https://nodejs.org/dist/latest-v26.x
  [[ "$("$HOME_DIR/node/bin/node" -v 2> /dev/null)" != v26.* ]] || return 0
  case "$(uname -m)" in x86_64) cpu=x64 ;; aarch64) cpu=arm64 ;; *) stop "no Node.js for $(uname -m)." ;; esac
  folder="$(mktemp -d /tmp/portslash-node.XXXXXX)"
  curl -fsSL "$base/SHASUMS256.txt" -o "$folder/sums"
  file="$(grep -oE "node-v[0-9.]+-linux-$cpu\.tar\.xz" "$folder/sums" | head -1)"
  curl -fsSL "$base/$file" -o "$folder/$file"
  (cd "$folder" && grep " $file\$" sums | sha256sum -c --quiet) || stop "the download of Node.js is damaged. Try again."
  mkdir -p "$HOME_DIR/node"
  tar -xJf "$folder/$file" -C "$HOME_DIR/node" --strip-components=1 --no-same-owner
  rm -r "${folder:?}"
}

prepare() {
  install_packages
  id portslash > /dev/null 2>&1 || useradd --system --user-group --home-dir "$HOME_DIR" --shell /usr/sbin/nologin portslash
  mkdir -p "$HOME_DIR/releases" "$HOME_DIR/cache"
  chown portslash: "$HOME_DIR/releases" "$HOME_DIR/cache"
  add_swap
  install_node
}

# --- 2. The proxy -----------------------------------------------------------

read_port() { python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["settings"].get(sys.argv[2]) or "")' "$STATE" "$1"; }

install_core() {
  mkdir -p "$CORE" /var/lib/portslash/challenges
  cp "$SOURCE"/services/proxy/{address,backends,ctl,nginx,problem,routes,store,streams,firewall,wizard}.py "$SOURCE/services/proxy/portslash" "$CORE/"
  chmod 755 "$CORE/ctl.py" "$CORE/portslash"
  ln -sfn "$CORE/portslash" "$COMMAND"
  cp "$SOURCE"/services/proxy/systemd/* "$UNITS/"
  systemctl daemon-reload
  # Nginx reads the TCP and UDP services next to `http`, after the module that knows them. [f]: not an error while there is no file.
  echo 'include /etc/portslash/stream.con[f];' > /etc/nginx/modules-enabled/90-portslash-stream.conf

  # The first free ones. After that they stay: people and tunnels count on them.
  if [ -f "$STATE" ]; then
    HTTPS_PORT=$(read_port https_port)
    TUNNEL_PORT=$(read_port tunnel_port)
    PORT=$(read_port dashboard_port)
  else
    HTTPS_PORT=443
    if is_busy 443; then HTTPS_PORT=$(free_port 8443); fi
    TUNNEL_PORT=$(free_port 8080)
    PORT=$(free_port 3000)
  fi
  "$COMMAND" install "$HTTPS_PORT" "$TUNNEL_PORT" "$PORT"
  systemctl enable -q --now portslash-ctl.socket portslash-tick.timer
  if has ufw && ufw status | grep -q "Status: active"; then
    ufw allow "$HTTPS_PORT/tcp" > /dev/null
    ufw allow 80/tcp > /dev/null
  fi
}

own_address() {
  local address
  address="$(ip -4 route get 1.1.1.1 2> /dev/null | sed -nE 's/.* src ([0-9.]+).*/\1/p')"
  echo "${address:-$(hostname -I | awk '{ print $1 }')}"
}

# --- 3. Database and settings -----------------------------------------------

make_database() {
  local port password
  systemctl start postgresql
  port="$(pg_lsclusters -h | awk '$4 ~ /online/ { print $3 }' | tail -1)"
  [ -n "$port" ] || stop "PostgreSQL does not start. See why with: journalctl -u 'postgresql@*'"
  password="$(openssl rand -hex 24)"
  if [ "$(in_postgres -p "$port" -c "SELECT 1 FROM pg_roles WHERE rolname = 'portslash'")" != 1 ]; then
    in_postgres -p "$port" -c "CREATE ROLE portslash LOGIN"
  fi
  # Not as an argument: everyone on the server can see those.
  in_postgres -p "$port" <<< "ALTER ROLE portslash LOGIN PASSWORD '$password'"
  if [ "$(in_postgres -p "$port" -c "SELECT 1 FROM pg_database WHERE datname = 'portslash'")" != 1 ]; then
    in_postgres -p "$port" -c "CREATE DATABASE portslash OWNER portslash ENCODING 'UTF8' TEMPLATE template0"
  fi
  DATABASE_URL="postgresql://portslash:$password@127.0.0.1:$port/portslash"
}

write_settings() {
  local address
  address="$("$COMMAND" address ip "$(own_address)")"
  make_database
  (
    umask 077
    cat > "$ENV_FILE.new" << TEXT
# After a change: sudo systemctl restart portslash
# All settings: docs/guide/getting-started.md. The address is changed in the dashboard, or with: sudo portslash address
DATABASE_URL='$DATABASE_URL'
BETTER_AUTH_SECRET='$(openssl rand -base64 32)'
APP_URL='${address#Done: }'
TEXT
  )
  # The key of the wizard. It is there until someone finished it.
  "$COMMAND" wizard-link > /dev/null
  chown root:portslash "$ENV_FILE.new"
  chmod 640 "$ENV_FILE.new"
  mv "$ENV_FILE.new" "$ENV_FILE"
}

# Keys of this server for notifications on phones and computers, also for a server from before they were made.
# Fails when there are some already.
add_push_keys() {
  if grep -q '^VAPID_' "$ENV_FILE"; then return 1; fi
  "$HOME_DIR/node/bin/node" -e '
    const curve = require("node:crypto").createECDH("prime256v1");
    curve.generateKeys();
    // A private key that starts with zeros comes out shorter than the 32 bytes that are asked for.
    const secret = Buffer.concat([Buffer.alloc(32), curve.getPrivateKey()]).subarray(-32);
    console.log(`VAPID_PUBLIC_KEY=${curve.getPublicKey().toString("base64url")}`);
    console.log(`VAPID_PRIVATE_KEY=${secret.toString("base64url")}`);
    console.log("VAPID_SUBJECT=https://github.com/alterbytedev/portslash-nginx-proxy");
  ' >> "$ENV_FILE"
}

# --- 4. The dashboard -------------------------------------------------------

build() {
  local git=(git -c "safe.directory=$SOURCE" -C "$SOURCE")
  "${git[@]}" rev-parse HEAD > /dev/null 2>&1 || stop "$SOURCE is not a clone made with git."
  [ -z "$("${git[@]}" status --porcelain --untracked-files=no)" ] || note "Changes that are not committed are left out of the dashboard."
  echo "Version: $("${git[@]}" log -1 --format='%h %s')"
  mkdir "$RELEASE"
  "${git[@]}" archive HEAD | tar -x -C "$RELEASE"
  chown -hR portslash: "$RELEASE"
  ln -s "$ENV_FILE" "$RELEASE/.env"
  (
    # "&&", because Bash does not stop at an error in here by itself.
    cd "$RELEASE" &&
      as_app npm ci --include=dev --no-fund --no-audit &&
      # Updates the database and builds.
      as_app env NODE_ENV=production npm run build
  ) || { rm -rf "${RELEASE:?}"; stop "the build failed, see above. What ran before still runs: solve it and run this again."; }
}

write_service() {
  cat > "$UNITS/portslash.service" << TEXT
[Unit]
Description=portslash: the dashboard
After=network-online.target postgresql.service
Wants=network-online.target

[Service]
User=portslash
WorkingDirectory=$HOME_DIR/current
Environment=NODE_ENV=production
Environment=PATH=$HOME_DIR/node/bin:/usr/bin:/bin
# Only this server can reach it. Visitors come in through Nginx.
ExecStart=$HOME_DIR/node/bin/node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port $PORT
Restart=always
RestartSec=3
# How Node.js answers when it is asked to stop.
SuccessExitStatus=143
# It can read its own code, and only write what it saves between visits.
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=$HOME_DIR/releases

[Install]
WantedBy=multi-user.target
TEXT
  systemctl daemon-reload
  systemctl enable -q portslash
}

start() {
  ln -sfn "$1" "$HOME_DIR/current"
  systemctl restart portslash
  for _ in $(seq 60); do
    curl -sf -o /dev/null "http://127.0.0.1:$PORT/portslash/api/health/ready" && return
    sleep 1
  done
  return 1
}

go_live() {
  local before old
  before="$(readlink "$HOME_DIR/current" || true)"
  # Only what belongs to the framework, not the code.
  chown -hR root: "$RELEASE"
  chown -hR portslash: "$RELEASE/.next"
  if start "$RELEASE"; then
    # The version before stays, to go back to.
    for old in /opt/portslash/releases/2*; do
      if [ "$old" != "$RELEASE" ] && [ "$old" != "$before" ]; then rm -rf "${old:?}"; fi
    done
    return
  fi
  journalctl -u portslash -n 30 --no-pager
  if [ -n "$before" ] && start "$before"; then
    rm -rf "${RELEASE:?}"
    stop "the new version does not start, see above. The version before runs again."
  fi
  stop "the dashboard does not start, see above. Check $ENV_FILE and run this again."
}

database_port() { sed -nE "s|^DATABASE_URL='.*@127\.0\.0\.1:([0-9]+)/.*|\1|p" "$ENV_FILE" 2> /dev/null || true; }

write_backup() {
  local port
  port="$(database_port)"
  # A database somewhere else has the backups of its host.
  [ -n "$port" ] || return 0
  cat > "$HOME_DIR/backup.sh" << TEXT
#!/bin/sh
# Saves the accounts and the routes, and keeps the last 14 of each. Put a copy somewhere else too.
set -eu
umask 077
mkdir -p /opt/portslash/backups
cd /opt/portslash/backups
now="\$(date +%Y%m%d-%H%M%S)"
(cd / && runuser -u postgres -- pg_dump -p $port -Fc portslash) > "\$now.part"
mv "\$now.part" "\$now.dump"
cp /etc/portslash/routes.json "\$now.routes.json"
ls -1t ./*.dump | tail -n +15 | xargs -r rm --
ls -1t ./*.routes.json | tail -n +15 | xargs -r rm --
TEXT
  chmod 700 "$HOME_DIR/backup.sh"
  printf '[Unit]\nDescription=portslash: backup\n\n[Service]\nType=oneshot\nExecStart=%s\n' "$HOME_DIR/backup.sh" > "$UNITS/portslash-backup.service"
  printf '[Unit]\nDescription=portslash: backup every night\n\n[Timer]\nOnCalendar=*-*-* 03:17\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n' > "$UNITS/portslash-backup.timer"
  systemctl daemon-reload
  systemctl enable -q --now portslash-backup.timer
}

# --- 5. Removing it ---------------------------------------------------------

uninstall() {
  step "Removing portslash"
  if has portslash; then portslash close-firewall || true; fi
  systemctl disable -q --now portslash portslash-ctl.socket portslash-tick.timer portslash-backup.timer 2> /dev/null || true
  rm -f /etc/systemd/system/portslash.service /etc/systemd/system/portslash-ctl.socket /etc/systemd/system/portslash-ctl@.service
  rm -f /etc/systemd/system/portslash-tick.service /etc/systemd/system/portslash-tick.timer
  rm -f /etc/systemd/system/portslash-backup.service /etc/systemd/system/portslash-backup.timer
  systemctl daemon-reload
  rm -f /etc/nginx/conf.d/portslash.conf /etc/nginx/modules-enabled/90-portslash-stream.conf /usr/local/bin/portslash
  if has nginx && nginx -t 2> /dev/null; then systemctl reload nginx || true; fi
  rm -rf /usr/local/lib/portslash /var/lib/portslash
  rm -rf /opt/portslash/releases /opt/portslash/current /opt/portslash/node /opt/portslash/cache
}

keep_data() {
  echo "Removed. Routes are kept in /etc/portslash, settings and backups in $HOME_DIR, accounts in PostgreSQL."
  echo "sudo ./setup.sh brings it back as it was. To delete those too: sudo ./setup.sh --purge"
}

delete_data() {
  local port
  port="$(database_port)"
  if [ -n "$port" ] && has pg_lsclusters; then
    in_postgres -p "$port" -c "DROP DATABASE IF EXISTS portslash"
    in_postgres -p "$port" -c "DROP ROLE IF EXISTS portslash"
  fi
  rm -rf /opt/portslash /etc/portslash
  if id portslash > /dev/null 2>&1; then userdel portslash; fi
  echo "Everything of portslash is gone. Nginx, PostgreSQL and certificates of Let's Encrypt stay."
}

# --- Everything in order ----------------------------------------------------

show_wizard() {
  local link here public
  link="$("$COMMAND" wizard-link)"
  here="$(own_address)"
  public="$(curl -s -m 5 https://api.ipify.org || true)"
  cat << TEXT

  Ready. Open this address in a browser. It warns about the certificate the first time; that is right for now.

    $link
TEXT
  if [[ "$public" =~ ^[0-9.]+$ ]] && [ "$public" != "$here" ]; then
    printf '\n  From outside your network, when port %s is open:\n\n    %s\n' "$HTTPS_PORT" "${link/$here/$public}"
  fi
  cat << TEXT

  Not reachable? Run this on your own computer, and open https://localhost:8443/portslash/setup${link##*/portslash/setup}

    ssh -L 8443:127.0.0.1:$HTTPS_PORT ${SUDO_USER:-root}@$here
TEXT
}

main() {
  [ "$(id -u)" = 0 ] || stop "run it with sudo: sudo ./setup.sh"
  has apt-get || stop "this script is for Debian and Ubuntu."
  [ -d /run/systemd/system ] || stop "this system runs without systemd, which keeps portslash running."
  exec 9> /run/portslash-install.lock
  flock -n 9 || stop "it is running already."
  case "${1:-}" in
    --uninstall) uninstall; keep_data; return ;;
    --purge) uninstall; delete_data; return ;;
    "") ;;
    *) stop "'$1' is not an option. See the first lines of this file." ;;
  esac

  if [ -L "$HOME_DIR/current" ]; then
    step "1/3 Packages"
    prepare
    if [ -x "$HOME_DIR/backup.sh" ]; then "$HOME_DIR/backup.sh"; fi
    step "2/3 New version. This takes a few minutes, and portslash keeps running"
    build
    step "3/3 Start"
    install_core
  else
    step "1/4 Packages"
    prepare
    step "2/4 The proxy and the database"
    install_core
    [ -f "$ENV_FILE" ] || write_settings
    step "3/4 The dashboard. This takes a few minutes"
    build
    step "4/4 Start, now and after every restart of the server"
  fi
  write_service
  go_live
  # Only now: a version from before, which may have to come back, does not take these.
  if add_push_keys; then start "$RELEASE" || stop "the dashboard does not start with the keys for notifications. Check $ENV_FILE."; fi
  write_backup

  if [ -f /etc/portslash/setup.json ]; then
    show_wizard
  else
    printf '\n  It runs: %s/portslash\n' "$(sed -nE "s/^APP_URL='(.*)'/\1/p" "$ENV_FILE")"
  fi
  printf '\n  Is everything running?   sudo portslash status\n'
}

main "$@"

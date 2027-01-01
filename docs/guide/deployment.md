# On your server

portslash runs on the server whose Nginx it manages. `setup.sh` installs it, updates it and removes it.

**You need**

- Debian 12 or newer, or Ubuntu 22.04 or newer, and a user who can use `sudo`.
- About 2.5 GB of memory for the build. With less, the script adds 2 GB of swap.
- No domain and no public IP address: you choose how people reach it in the wizard.

## Install

```bash
sudo apt-get update && sudo apt-get install -y git
git clone https://github.com/alterbytedev/portslash-nginx-proxy.git
cd portslash-nginx-proxy
sudo ./setup.sh
```

For a released version instead of the newest code, run `git checkout v1.0.0` before `setup.sh`.

It asks nothing, takes a few minutes, and ends with a link to the wizard. The wizard has three steps: your admin
account, the address, and who can open new apps. Everything in it can be changed later under **Settings**.

- **Lost the link?** `sudo portslash wizard-link` makes a new one. The old one stops working.
- **Not reachable from your computer?** The script also prints an `ssh -L` command that opens it through SSH.
- **It stopped halfway?** Solve what it says and run it again.
- **Port 443 in use?** It takes 8443, or the next free one, and says so. Sites that are in Nginx already stay as they are.

## The address

Under **Settings > Server > Main address**, or in the wizard. Your routes stay the same with each of them.

| Choice | You do |
| --- | --- |
| A domain | Point an `A` record to the server, and open ports 80 and 443. The certificate of Let's Encrypt comes and renews by itself |
| The IP address | Nothing. Browsers warn about the certificate once |
| A tunnel, such as Tailscale Funnel or Cloudflare | Run the command that is shown, and fill in the address it gives you |

A new address has to be opened within two minutes, or the old one comes back. So a mistake cannot lock you out.

## Notifications on a phone or computer

Admins hear in the bell when an app stops answering. To get that on a device too, turn on notifications for it under
**Settings > My account**. `setup.sh` makes the keys for this. A browser only allows it on an address with a certificate it
trusts: a domain or a tunnel, not an IP address.

## Apps with an address of their own

For apps that do not work below a path. [Which address suits your apps](../../README.md#which-address-suits-your-apps) says when
you need it. Under **Settings > Server > Domain for apps**, once:

| Way | You do |
| --- | --- |
| Cloudflare Tunnel | Put the domain on Cloudflare and run the commands that are shown. No public IP address needed |
| Public IP address | Point an `A` record `*.example.com` to the server, and open ports 80 and 443. portslash needs port 443 for this |

The last command of the tunnel has to keep running. As a service, with `/etc/cloudflared/config.yml`:

```yaml
tunnel: portslash
credentials-file: /etc/cloudflared/portslash.json   # copy of the file that "tunnel create" made
ingress:
  - hostname: "*.example.com"
    service: http://localhost:8080
  - service: http_status:404
```

```bash
sudo cloudflared service install
```

- **A name that you use already**, such as `blog.example.com`, keeps leading to where it did. portslash warns when a route has such a name.
- **`cert.pem` in `~/.cloudflared`** can change the tunnels and DNS of the domain. The service does not need it: delete it when the setup is done.
- **Two levels**, such as `a.b.example.com`, have no certificate at Cloudflare.

## TCP and UDP

For a database, DNS or a game server: **Add route**, then **Other service**. Each one takes a public port of the server.
With `ufw` on, portslash opens it for the chosen IP addresses and closes it again; with `firewalld`, or a firewall of a
cloud or router, you open it yourself. The form says which applies. A Cloudflare Tunnel does not carry it: people reach the server by its IP address,
or by a name that points straight at it. An installation from before this needs `sudo ./setup.sh` once, which adds the
`libnginx-mod-stream` package of Nginx.

## What is where

| | |
| --- | --- |
| `/etc/portslash/routes.json` | The routes and the address |
| `/etc/nginx/conf.d/portslash.conf` | Made from it. Never change it by hand |
| `/opt/portslash/.env` | Settings of the dashboard. Only root and the dashboard can read them |
| `/opt/portslash/current` | The version that runs now. The one before is next to it, in `releases` |
| `/opt/portslash/backups` | Accounts and routes of every night and before every new version, the last 14 |
| `/usr/local/lib/portslash` | The proxy and the `portslash` command |

The dashboard only listens inside the server and has no root rights. It starts again by itself after a crash or a
restart of the server.

## Every day

```bash
sudo portslash status                     # the version, the address, and is everything running
sudo portslash list                       # the routes
sudo portslash reset-admin you@example.com   # nobody knows the password any more
sudo journalctl -u portslash -f           # what the dashboard says

# A new version. The old one stays when the new one does not work.
cd portslash-nginx-proxy && git pull && sudo ./setup.sh

# Or the newest release, when you installed one
git fetch --tags && git checkout "$(git tag --sort=-v:refname | head -1)" && sudo ./setup.sh
```

A new version only holds what is committed in Git.

## Go back to the version before

```bash
ls /opt/portslash/releases                # choose the older one
sudo ln -sfn /opt/portslash/releases/20270115-093000 /opt/portslash/current
sudo systemctl restart portslash
```

This changes the dashboard, not the database and not the proxy.

## Backups

A backup on the same server is lost with it, so copy them to another place too.

```bash
sudo /opt/portslash/backup.sh             # make one now

# Accounts. Everything after that backup is lost.
sudo systemctl stop portslash
sudo cat /opt/portslash/backups/20270115-031700.dump | sudo -u postgres pg_restore --clean --if-exists -d portslash
sudo systemctl start portslash

# Routes and the address
sudo cp /opt/portslash/backups/20270115-031700.routes.json /etc/portslash/routes.json
sudo ./setup.sh
```

Only the routes, also to another server: **Settings > Server > Backup**.

## Remove it

```bash
sudo ./setup.sh --uninstall               # routes, accounts and backups stay
sudo ./setup.sh --purge                   # deletes those too
```

Nginx, PostgreSQL and certificates of Let's Encrypt stay. So does `/swapfile`, when it was added.

## Monitoring

- **Errors** of the dashboard are under **Settings > Errors**, see [Errors](./errors.md).
- **Speed of the pages as people feel it**: search the log of the dashboard for `web-vital`.
- Something does not work? See [Problems](./getting-started.md#problems).

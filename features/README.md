# portslash features

**portslash is a free, open source web dashboard for an Nginx reverse proxy.** You have apps running on ports. portslash
gives each one a web address, decides who may open it, and tells you when one stops. No Nginx files to edit, no Docker.

[Get portslash on GitHub](https://github.com/alterbytedev/portslash-nginx-proxy)

## Highlights

- [Give an app a web address in seconds](#give-an-app-a-web-address-in-seconds)
- [See where it breaks, and how to fix it](#see-where-it-breaks-and-how-to-fix-it)
- [Know before your visitors do](#know-before-your-visitors-do)
- [Put a sign-in in front of any app](#put-a-sign-in-in-front-of-any-app)
- [Share the work between several servers](#share-the-work-between-several-servers)
- [TCP and UDP too](#tcp-and-udp-too)
- [Nginx settings, without Nginx files](#nginx-settings-without-nginx-files)
- [Path or subdomain, your choice](#path-or-subdomain-your-choice)
- [Works without a public IP address](#works-without-a-public-ip-address)
- [Everything on one screen](#everything-on-one-screen)
- [Know who changed what](#know-who-changed-what)
- [On your phone too](#on-your-phone-too)

---

## Give an app a web address in seconds

Type a name, pick the app, save. portslash lists the ports on your server where a web app is answering, so you do not have
to remember them.

![Adding a route: the running apps are offered as buttons, and the new web address is shown while you type](./images/add-route.png)

- `localhost:4001` becomes `https://shop.example.com/` or `https://example.com/shop/`
- Apps on this server, on another device in your network, or in a container
- WebSocket and streaming work without a setting
- Test the connection before you save

## See where it breaks, and how to fix it

"502 Bad Gateway" says little. Choose **See why** next to the app, and portslash draws the way from your visitor to your app, marks the step that fails, and gives
you the commands to check it, ready to copy.

![A diagram from visitor to portslash to the app, with the last step broken, and three steps to check](./images/not-responding.png)

- Shows at once whether the problem is in the app, not in the proxy
- Other advice for an app on another device: its network and firewall
- **Check again** without reloading the page
- The list stays short, also when several apps are down

## Know before your visitors do

When an app stops answering, admins get a notification, and another one when it is back. A short restart stays quiet.

![A notification that an app is not responding](./images/notification.png)

- In the dashboard, and as a push notification on your phone or computer
- Push needs an address with a trusted certificate: a domain or a tunnel

## Put a sign-in in front of any app

Many self-hosted tools have no login of their own. Turn on **Require login** and visitors sign in first.

![The sign-in page that a visitor sees before a protected app](./images/sign-in.png)

- **Require login**, **Password** for that one app, or **Public**
- **Only some people:** give a client the shop and keep the camera to yourself
- New apps require a login unless you choose otherwise
- Two-factor sign-in, and passwords hashed with Argon2id
- Your app receives the visitor's email address, if it wants to use it
- Open something for a while only: "turn off by itself in 2 hours"

## Share the work between several servers

Add another server to a route, and they take turns. One stops? The others take over, and you get a notification.

- Up to 10 servers for one web app, on this server or others in your network
- "Keep each visitor on the same server" for apps that need it
- The list shows how many are running, such as "2 of 3"

![A route with three servers that take turns](./images/load-balancing.png)

## TCP and UDP too

A database, DNS or a game server: give it a public port, and choose which IP addresses can connect.

- TCP, UDP or both, with up to 10 servers that take turns
- Closed to all but the addresses you enter, unless you say that anyone can connect
- With `ufw`, the port opens and closes by itself

![A new TCP service with its public port, the firewall note and the allowed IP address](./images/tcp-udp.png)

## Nginx settings, without Nginx files

Upload size, waiting times, buffering and extra headers for each app, under **Advanced**. A **?** next to each one says
what it does in plain words.

![The Advanced settings of a route, with the help for one of them open](./images/advanced.png)

## Path or subdomain, your choice

Most tools give you one of the two. portslash does both, per app, and explains the difference inside the dashboard.

![The built-in guide: how a request reaches your app, and the two kinds of web address](./images/how-it-works.png)

- **Shared address:** `example.com/shop/`, needs nothing extra
- **Own address:** `shop.example.com`, works with almost any app without changing it
- Rename an app and let the old address redirect

## Works without a public IP address

A three-step wizard sets it up. Use your own domain, the IP address of the server, or a tunnel such as Tailscale Funnel
or Cloudflare Tunnel. The command to run is shown, ready to copy.

![The setup wizard with the choice of a tunnel and its command](./images/setup-address.png)

- Certificates from Let's Encrypt for your own domain
- A new address that does not work is undone by itself, so you cannot lock yourself out

## Everything on one screen

How many apps you have, which ones answer, which are open to everyone, and what changed lately.

![The dashboard with the routes, how many answer, and TCP and UDP services](./images/routes.png)

## Know who changed what

Every change to a route, a setting or an account is written down, with sign-ins.

![The activity log](./images/activity.png)

## On your phone too

<img src="./images/phone.png" width="300" alt="The dashboard on a phone">

## Safe by design

- A change that Nginx refuses is undone at once, and your other apps keep running
- Sites that are in Nginx already stay as they are
- When the dashboard is down, apps that require a login stay closed
- The first change in a browser tab asks for your password
- A backup of accounts and routes every night

## For people who like the terminal

```bash
sudo portslash add shop 4001                  # ask to sign in, the default
sudo portslash add preview 3000 --public --for 2h
sudo portslash list
sudo portslash status
```

The same rules as the dashboard, and it works when the dashboard is down.

## Easy to install

On Debian 12+ or Ubuntu 22.04+:

```bash
git clone https://github.com/alterbytedev/portslash-nginx-proxy.git
cd portslash-nginx-proxy
sudo ./setup.sh
```

It asks nothing, installs what is missing and prints a link to the wizard. MIT license.

## Good to know

- TCP and UDP services have no sign-in and no web address: choose which IP addresses can connect.
- Apps on a shared address are not isolated from each other in the browser. Only add apps you trust, or give an app its
  own address.

---

*The pictures show example data.*

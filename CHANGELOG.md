# Changelog

What people who use portslash notice. Versions follow [Semantic Versioning](https://semver.org).

## 1.0.0

The first stable release.

### New since 0.1.0

- Several servers behind one web route: they take turns, and cover for each other. Optionally each visitor stays on
  the same one.
- TCP and UDP services, such as a database or DNS, for the IP addresses that you choose. With `ufw`, portslash opens
  and closes the port itself.
- A route with "Require login" can be limited to chosen people.
- More Nginx settings per app under **Advanced**: wait to connect, buffering of uploads and answers, and extra
  headers, each with a **?** that explains it.
- The form says what a port needs: the lowest one Nginx can use, and what to open in the firewall.
- The version is shown under **Settings > Server**, in `portslash status` and with `portslash --version`.

### Fixed

- A message, such as the result of **Test connection**, was hidden behind an open panel.

### Upgrade from 0.1.0

`git pull && sudo ./setup.sh`. It installs the `libnginx-mod-stream` package of Nginx. Routes, accounts and
settings stay.

### Known limits

- With `firewalld`, or a firewall of a cloud or router, you open the port of a TCP or UDP service yourself.
- A Cloudflare Tunnel does not carry TCP or UDP.

## 0.1.0

Web routes with a shared or an own address, sign-in for apps, the setup wizard and `setup.sh`.

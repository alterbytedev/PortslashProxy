"""Writes the Nginx settings from the routes. Every value was checked in routes.py or address.py: nothing here comes in unread."""

from pathlib import Path

import address
from routes import RESERVED

# Better Auth sets fewer than this. Whatever is left after them empties the whole header.
COOKIES = 8
# Nginx does not start when it has to listen on something that this computer does not have.
HAS_IPV6 = Path("/proc/net/if_inet6").exists()
# The prefixes are added by browsers and Better Auth on https.
OURS = rf"(?:__Secure-|__Host-)?{RESERVED}\."

HEADERS = """\
proxy_set_header Host $http_host;
proxy_set_header X-Real-IP $portslash_client;
proxy_set_header X-Forwarded-For $portslash_client;
proxy_set_header X-Forwarded-Proto $portslash_scheme;
proxy_set_header X-Forwarded-Host $http_host;
proxy_set_header Upgrade $http_upgrade;
proxy_set_header Connection $portslash_connection;"""


def indent(text: str, depth: int) -> str:
    return "\n".join(" " * depth + line if line else line for line in text.splitlines())


def message(title: str, text: str) -> str:
    return (
        "<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content='width=device-width'>"
        f"<title>{title}</title><body style='font:16px system-ui;max-width:32rem;margin:20vh auto;padding:0 1rem'>"
        f"<h1 style='font-size:1.4rem'>{title}</h1><p>{text}</p></body></html>"
    )


def cookie_maps() -> str:
    """Nginx cannot take one cookie out of the header, so each map takes out one of ours."""
    maps, source = [], "$http_cookie"
    for i in range(1, COOKIES + 1):
        maps.append(
            f"map {source} $portslash_cookie_{i} {{\n    default {source};\n"
            f'    "~^(?<ps_a{i}>(?:.*;\\s*)?){OURS}[^;]*(?:;\\s*)?(?<ps_b{i}>.*)$" $ps_a{i}$ps_b{i};\n}}'
        )
        source = f"$portslash_cookie_{i}"
    maps.append(f'map {source} $portslash_cookie {{\n    default {source};\n    "~(?:^|;\\s*){OURS}" "";\n}}')
    return "\n".join(maps)


def proxy(route: dict) -> str:
    """How a request reaches the backend, whatever its address in the browser is."""
    prefix = f"/{route['name']}/" if route["name"] else "/"
    strip = bool(route["name"]) and not route["keep_prefix"]
    lines = [f"proxy_pass {route['scheme']}://{route['address']}:{route['port']}{'/' if strip else ''};"]
    if route["scheme"] == "https":
        lines += ["proxy_ssl_server_name on;", f"proxy_ssl_name {route['host'].strip('[]')};"]
    if strip:
        lines += [
            f"set $portslash_prefix /{route['name']};",
            # The app does not know its prefix, so its redirects and cookies get it here. Unless it does know: the first line that fits wins.
            f"proxy_redirect ~^({prefix}.*)$ $1;",
            f"proxy_redirect http://$http_host{prefix} {prefix};",
            f"proxy_redirect https://$http_host{prefix} {prefix};",
            f"proxy_redirect http://$http_host/ {prefix};",
            f"proxy_redirect https://$http_host/ {prefix};",
            f"proxy_redirect {route['scheme']}://{route['address']}:{route['port']}/ {prefix};",
            f"proxy_redirect / {prefix};",
            f"proxy_cookie_path ~^({prefix[:-1]}(?:/.*)?)$ $1;",
            f"proxy_cookie_path / {prefix};",
        ]
    return "\n".join(lines)


def protection(route: dict, passwords: str) -> str:
    if route["access"] == "login":
        return (
            f"auth_request /{RESERVED}/_gate;\nauth_request_set $portslash_user $upstream_http_x_portslash_user;\n"
            "error_page 401 = @portslash_login;\nerror_page 500 = @portslash_login_down;\nerror_page 502 504 = @portslash_app_down;"
        )
    if route["access"] == "password":
        # The app gets no password that was meant for us.
        return f'auth_basic "{RESERVED}";\nauth_basic_user_file {passwords}/{route["password"]["id"]};\nset $portslash_authorization "";'
    return ""


def location(match: str, *body: str) -> str:
    return f"location {match} {{\n{indent(chr(10).join(part for part in body if part), 4)}\n}}"


def write_route(route: dict, settings: dict, passwords: str) -> str:
    name = route["name"]
    path = f"/{name}/" if name else "/"
    parts = []
    if not route["enabled"]:
        # Said out loud, or a route on / would answer here.
        parts = [location(f"= /{name}", "return 404;")] if name else []
        parts.append(location(f"^~ {path}" if name else "/", "return 404;"))
    else:
        limits = f"client_max_body_size {route['max_upload_mb'] or settings['max_upload_mb']}m;\n" + "\n".join(
            f"proxy_{way}_timeout {route['timeout'] or settings['timeout']}s;" for way in ("read", "send")
        )
        body = (protection(route, passwords), proxy(route), limits)
        if not name:
            # A service worker on / would control the dashboard too.
            parts.append(location("/", "if ($http_service_worker) { return 403; }", *body))
        else:
            parts.append(location(f"= /{name}", *body) if route["keep_prefix"] else location(f"= /{name}", f"return 302 {path}$is_args$args;"))
            parts.append(location(f"^~ {path}", *body))
    for old in route["old_names"]:
        # 307 keeps a form that was sent, and browsers do not remember it for ever.
        parts.append(location(f"= /{old}", f"return 307 {path}$is_args$args;"))
        parts.append(location(f"^~ /{old}/", f"if ($request_uri ~ ^/{old}/(.*)$) {{ return 307 {path}$1; }}", f"return 307 {path};"))
    return "\n".join(parts)


def write_listeners(state: dict, folder: Path) -> str:
    """The tunnel comes in on this computer. Visitors who come directly get https, on every address."""
    settings, lines = state["settings"], [f"listen 127.0.0.1:{state['settings']['tunnel_port']};"]
    ports = {settings["https_port"]} - {None}
    name, certificate = "_", (folder / "tls/cert.pem", folder / "tls/key.pem")
    if state["address"] and state["address"]["kind"] == "domain":
        name, port = address.split(state["address"]["url"])
        ports.add(port)
        found = address.certificate_of(name)
        certificate = (found / "fullchain.pem", found / "privkey.pem")
    for port in sorted(ports):
        lines += [f"listen {port} ssl;"] + ([f"listen [::]:{port} ssl;"] if HAS_IPV6 else [])
    if ports:
        lines += [f"ssl_certificate {certificate[0]};", f"ssl_certificate_key {certificate[1]};"]
    return "\n".join([*lines, f"server_name {name};"])


def write_plain_http(domain: str) -> str:
    """Port 80 of our own domain: Let's Encrypt looks here, everyone else goes to https."""
    body = "\n".join([
        "listen 80;", *(["listen [::]:80;"] if HAS_IPV6 else []), f"server_name {domain};", "server_tokens off;",
        location("^~ /.well-known/acme-challenge/", f"root {address.CHALLENGES};", "default_type text/plain;"),
        location("/", f"return 301 https://{domain}$request_uri;"),
    ])
    return f"server {{\n{indent(body, 4)}\n}}\n"


def write_config(state: dict, folder: Path, ask_for: str | None = None) -> str:
    """`ask_for`: a domain that needs its first certificate, so only port 80 can answer for it."""
    passwords = str(folder / "passwords")
    settings = state["settings"]
    dashboard = f"http://127.0.0.1:{settings['dashboard_port']}"
    no_root = "" if any(route["name"] == "" for route in state["routes"]) else (
        location("= /", f"return 302 /{RESERVED};") + "\n" + location("/", "return 404;")
    )
    server = "\n\n".join(part for part in [
        f"{write_listeners(state, folder)}\nserver_tokens off;\nabsolute_redirect off;\ndefault_type text/html;",
        'set $portslash_user "";\nset $portslash_prefix "";\nset $portslash_authorization $http_authorization;',
        "proxy_http_version 1.1;\nproxy_buffering off;\n"
        # Else an app could ask for a service worker outside its own folder.
        "proxy_hide_header Service-Worker-Allowed;\n"
        # The dashboard cuts the tie with windows of others. With the same header, an app would stay connected to it.
        "proxy_hide_header Cross-Origin-Opener-Policy;\n" + HEADERS + "\n"
        "proxy_set_header Cookie $portslash_cookie;\nproxy_set_header Authorization $portslash_authorization;\n"
        "proxy_set_header X-Forwarded-Prefix $portslash_prefix;\nproxy_set_header X-Portslash-User $portslash_user;\n"
        "error_page 502 504 = @portslash_app_down;",
        location(f"= /{RESERVED}", f"proxy_pass {dashboard};", HEADERS),
        location(f"^~ /{RESERVED}/", f"proxy_pass {dashboard};", HEADERS),
        location(
            f"= /{RESERVED}/_gate", "internal;", f"proxy_pass {dashboard}/{RESERVED}/api/gate;", "proxy_pass_request_body off;",
            'proxy_set_header Content-Length "";', "proxy_set_header Cookie $http_cookie;", "proxy_set_header Host $http_host;",
            "proxy_connect_timeout 5s;", "proxy_read_timeout 10s;",
        ),
        location("@portslash_login", f"if ($portslash_page) {{ return 302 /{RESERVED}/open$request_uri; }}", "return 401;"),
        location("@portslash_login_down", f'return 503 "{message("Sign-in is not available right now", "Try again in a moment.")}";'),
        location("@portslash_app_down", f'return 502 "{message("This app is not answering", "It may be starting or turned off. Try again in a moment.")}";'),
        *(write_route(route, settings, passwords) for route in state["routes"]),
        no_root,
    ] if part)
    current = state["address"]
    domain = ask_for or (address.split(current["url"])[0] if current and current["kind"] == "domain" else None)
    return f"""\
# Written by portslash. Do not edit: the next change replaces this file.

map $http_upgrade $portslash_connection {{
    default upgrade;
    "" "";
}}
# Only a page can show a sign-in. Other requests get 401.
map "$request_method $http_accept" $portslash_page {{
    default 0;
    "~^GET .*text/html" 1;
}}
# A tunnel says who the visitor is. From everyone else, that would be a visitor who chooses their own address.
map $server_port $portslash_client {{
    default $remote_addr;
    {settings['tunnel_port']} $http_x_forwarded_for;
}}
map $server_port $portslash_scheme {{
    default https;
    {settings['tunnel_port']} $http_x_forwarded_proto;
}}
# What an app gets to see: every cookie but ours.
{cookie_maps()}

server {{
{indent(server, 4)}
}}
{write_plain_http(domain) if domain else ""}"""

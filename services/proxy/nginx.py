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


def upstream_name(route: dict) -> str:
    # A name of a route has no dot, so no two are the same.
    return f"{RESERVED}.{route['name']}"


def write_upstream(route: dict) -> str:
    """Several servers that take turns. One that fails is left out for a moment."""
    # "localhost" is two addresses to Nginx, and would get twice the turns.
    servers = [f"server {'127.0.0.1' if each['address'] == 'localhost' else each['address']}:{each['port']} max_fails=1 fail_timeout=10s;" for each in [route, *route["more"]]]
    body = [f"zone {upstream_name(route)} 64k;", *(["hash $portslash_client consistent;"] if route["sticky"] else []), *servers]
    return f"upstream {upstream_name(route)} {{\n{indent(chr(10).join(body), 4)}\n}}"


def proxy(route: dict) -> str:
    """How a request reaches the backend, whatever its address in the browser is."""
    prefix = f"/{route['name']}/" if route["name"] else "/"
    strip = bool(route["name"]) and not route["keep_prefix"] and not route["own_address"]
    every = [route, *route["more"]]
    target = upstream_name(route) if route["more"] else f"{route['address']}:{route['port']}"
    lines = [f"proxy_pass {route['scheme']}://{target}{'/' if strip else ''};"]
    # With several servers, one that is gone must not keep a visitor waiting.
    wait = route["connect_timeout"] or (5 if route["more"] else None)
    if wait:
        lines.append(f"proxy_connect_timeout {wait}s;")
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
            *(f"proxy_redirect {route['scheme']}://{each['address']}:{each['port']}/ {prefix};" for each in every),
            f"proxy_redirect / {prefix};",
            f"proxy_cookie_path ~^({prefix[:-1]}(?:/.*)?)$ $1;",
            f"proxy_cookie_path / {prefix};",
        ]
    if route["own_address"]:
        # An app that thinks it is on its own port sends people there.
        known = {f"{each[key]}:{each['port']}" for each in every for key in ("address", "host")}
        lines += [f"proxy_redirect {route['scheme']}://{backend}/ /;" for backend in sorted(known)]
        lines += ["proxy_redirect http://$http_host/ /;"]
    return "\n".join(lines)


def limited(route: dict) -> bool:
    return route["access"] == "login" and bool(route["people"])


def protection(route: dict, passwords: str) -> str:
    if route["access"] == "login":
        gate = "/.portslash/gate"
        if not route["own_address"]:
            # A list of people is asked at a gate of its own.
            gate = f"/{RESERVED}/_gate" + (f"/{route['name']}" if limited(route) else "")
        return (
            f"auth_request {gate};\nauth_request_set $portslash_user $upstream_http_x_portslash_user;\n"
            "error_page 401 = @portslash_login;\n"
            + ("error_page 403 = @portslash_no_access;\n" if limited(route) else "")
            + "error_page 500 = @portslash_login_down;\nerror_page 502 504 = @portslash_app_down;"
        )
    if route["access"] == "password":
        # The app gets no password that was meant for us.
        return f'auth_basic "{RESERVED}";\nauth_basic_user_file {passwords}/{route["password"]["id"]};\nset $portslash_authorization "";'
    return ""


def location(match: str, *body: str) -> str:
    return f"location {match} {{\n{indent(chr(10).join(part for part in body if part), 4)}\n}}"


VARIABLES = 'set $portslash_user "";\nset $portslash_prefix "";\nset $portslash_authorization $http_authorization;'
LOGIN_DOWN = location("@portslash_login_down", f'return 503 "{message("Sign-in is not available right now", "Try again in a moment.")}";')
APP_DOWN = location("@portslash_app_down", f'return 502 "{message("This app is not answering", "It may be starting or turned off. Try again in a moment.")}";')


NO_ACCESS = location(
    "@portslash_no_access",
    f'return 403 "{message("You have no access to this app", "You are signed in as $portslash_user. Ask an admin to add you, or sign out on the dashboard and use another account.")}";',
)


def write_headers(headers: str) -> str:
    """Every header that an app gets from us, the ones that protect the dashboard and the visitor included."""
    return (
        headers + "\n"
        "proxy_set_header Cookie $portslash_cookie;\nproxy_set_header Authorization $portslash_authorization;\n"
        "proxy_set_header X-Forwarded-Prefix $portslash_prefix;\nproxy_set_header X-Portslash-User $portslash_user;"
    )


def write_extra_headers(route: dict, headers: str) -> str:
    """One `proxy_set_header` in a location drops all those from above it, so ours are written again with them."""
    if not route["headers"]:
        return ""
    # routes.read_headers let nothing through that could leave the quotes.
    return "\n".join([write_headers(headers), *(f'proxy_set_header {each["name"]} "{each["value"]}";' for each in route["headers"])])


def write_passing_on(headers: str) -> str:
    """What every app gets along, and never gets."""
    return (
        "proxy_http_version 1.1;\nproxy_buffering off;\n"
        # Else an app could ask for a service worker outside its own folder.
        "proxy_hide_header Service-Worker-Allowed;\n"
        # The dashboard cuts the tie with windows of others. With the same header, an app would stay connected to it.
        "proxy_hide_header Cross-Origin-Opener-Policy;\n" + write_headers(headers) + "\n"
        "error_page 502 504 = @portslash_app_down;"
    )


def write_limits(route: dict, settings: dict) -> str:
    lines = [
        f"client_max_body_size {route['max_upload_mb'] or settings['max_upload_mb']}m;",
        *(f"proxy_{way}_timeout {route['timeout'] or settings['timeout']}s;" for way in ("read", "send")),
    ]
    # Only what differs from what every app gets.
    if route["buffering"]:
        lines.append("proxy_buffering on;")
    if not route["request_buffering"]:
        lines.append("proxy_request_buffering off;")
    return "\n".join(lines)


def write_route(route: dict, settings: dict, passwords: str) -> str:
    name = route["name"]
    path = f"/{name}/" if name else "/"
    parts = []
    if not route["enabled"]:
        # Said out loud, or a route on / would answer here.
        parts = [location(f"= /{name}", "return 404;")] if name else []
        parts.append(location(f"^~ {path}" if name else "/", "return 404;"))
    else:
        body = (protection(route, passwords), proxy(route), write_limits(route, settings), write_extra_headers(route, HEADERS))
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
    elif state["address"] and state["apps"]:
        # The dashboard can be below the domain for apps. Its own name wins from the one for all others.
        name = f"{address.split(state['address']['url'])[0]} _"
    for port in sorted(ports):
        lines += [f"listen {port} ssl;"] + ([f"listen [::]:{port} ssl;"] if HAS_IPV6 else [])
    if ports:
        lines += [f"ssl_certificate {certificate[0]};", f"ssl_certificate_key {certificate[1]};"]
    return "\n".join([*lines, f"server_name {name};"])


def write_plain_http(domain: str, target: str | None = None) -> str:
    """Port 80 of our own domain: Let's Encrypt looks here, everyone else goes to https."""
    body = "\n".join([
        "listen 80;", *(["listen [::]:80;"] if HAS_IPV6 else []), f"server_name {domain};", "server_tokens off;",
        location("^~ /.well-known/acme-challenge/", f"root {address.CHALLENGES};", "default_type text/plain;"),
        location("/", f"return 301 https://{target or domain}$request_uri;"),
    ])
    return f"server {{\n{indent(body, 4)}\n}}\n"


def write_only(people: list[str]) -> str:
    """Who the gate lets in. In pieces: Nginx takes no long value, and the dashboard reads the headers as one list."""
    return "\n".join(f'proxy_set_header X-Portslash-Only "{",".join(people[i:i + 10])}";' for i in range(0, len(people), 10))


def ask_gate(path: str, target: str, people: list[str] | None = None) -> str:
    """Only the cookie and the host go along: Next.js answers a header such as `RSC` of an app with a redirect.
    `X-Portslash-Only` is ours alone, as the headers of the visitor stay behind."""
    return location(
        f"= {path}", "internal;", f"proxy_pass {target};", "proxy_pass_request_body off;", "proxy_pass_request_headers off;",
        'proxy_set_header Content-Length "";', "proxy_set_header Cookie $http_cookie;", "proxy_set_header Host $http_host;",
        write_only(people or []),
        "proxy_connect_timeout 5s;", "proxy_read_timeout 10s;",
    )


def write_app_server(state: dict, host: str, *body: str) -> str:
    """One name below the domain for apps."""
    lines = [f"listen 127.0.0.1:{state['settings']['tunnel_port']};"]
    if state["apps"]["kind"] == "direct":
        found = address.certificate_of(host)
        # A name that is no app has no certificate. It gets ours: a warning is better than the dashboard.
        ours = (found / "fullchain.pem", found / "privkey.pem") if (found / "fullchain.pem").exists() else state["own_certificate"]
        lines += ["listen 443 ssl;", *(["listen [::]:443 ssl;"] if HAS_IPV6 else []), f"ssl_certificate {ours[0]};", f"ssl_certificate_key {ours[1]};"]
    text = "\n\n".join(part for part in [
        "\n".join([*lines, f"server_name {host};", "server_tokens off;", "absolute_redirect off;", "default_type text/html;"]),
        # A cookie of the sign-in only exists on https.
        "if ($portslash_scheme = http) { return 308 https://$host$request_uri; }",
        location("= /.portslash/here", "default_type text/plain;", f'return 200 "{state["apps"]["mark"]}";'),
        *body,
    ] if part)
    return f"server {{\n{indent(text, 4)}\n}}\n"


def write_app(state: dict, route: dict, passwords: str) -> str:
    """An app on / of an address of its own: no prefix, and no dashboard."""
    host = address.app_host(state["apps"], route["name"])
    dashboard = f"http://127.0.0.1:{state['settings']['dashboard_port']}/{RESERVED}/api/app"
    headers = HEADERS.replace("$portslash_client", "$portslash_app_client")
    servers = []
    if not route["enabled"]:
        servers.append(write_app_server(state, host, location("/", "return 404;")))
    else:
        login = route["access"] == "login" and "\n\n".join([
            ask_gate("/.portslash/gate", f"{dashboard}/gate", route["people"]),
            # A ticket is in this address for a moment.
            location("^~ /.portslash/", "access_log off;", f"proxy_pass {dashboard}/;", headers),
            location("@portslash_login", "if ($portslash_page) { return 302 /.portslash/start$request_uri; }", "return 401;"),
            LOGIN_DOWN,
            NO_ACCESS,
        ])
        servers.append(write_app_server(
            state, host, VARIABLES, write_passing_on(headers), login or "", APP_DOWN,
            location("/", protection(route, passwords), proxy(route), write_limits(route, state["settings"]), write_extra_headers(route, headers)),
        ))
    for old in route["old_names"]:
        servers.append(write_app_server(state, address.app_host(state["apps"], old), location("/", f"return 307 https://{host}$request_uri;")))
    return "\n".join(servers)


def write_apps(state: dict, folder: Path, passwords: str) -> str:
    """Every app with an address of its own, and an answer for the names that nobody has."""
    apps = state["apps"]
    if not apps:
        return ""
    state = {**state, "own_certificate": (folder / "tls/cert.pem", folder / "tls/key.pem")}
    port80 = ""
    if apps["kind"] == "direct":
        port80 = write_plain_http(f"*.{apps['domain']}", "$host")
    return "\n".join([
        f"""
# The last one in the list is who asked. What stands before it can be made up by the visitor.
map $http_x_forwarded_for $portslash_last_address {{
    default "";
    "~([^,\\s]+)\\s*$" $1;
}}
map $server_port $portslash_app_client {{
    default $remote_addr;
    {state['settings']['tunnel_port']} $portslash_last_address;
}}
""",
        *(write_app(state, route, passwords) for route in state["routes"] if route["own_address"]),
        write_app_server(state, f"*.{apps['domain']}", location("/", "return 404;")),
        port80,
    ])


def write_listen(port: int, udp: bool) -> str:
    way = " udp" if udp else ""
    return "\n".join([f"listen {port}{way};", *([f"listen [::]:{port}{way};"] if HAS_IPV6 else [])])


def write_service(service: dict) -> str:
    name = f"{RESERVED}.{service['name']}"
    # "localhost" is two addresses to Nginx, and would get twice the turns.
    servers = [f"server {'127.0.0.1' if each['address'] == 'localhost' else each['address']}:{each['port']} max_fails=1 fail_timeout=10s;" for each in service["servers"]]
    parts = [f"upstream {name} {{\n{indent(chr(10).join(servers), 4)}\n}}"]
    allow = [*(f"allow {each};" for each in service["allow"]), "deny all;"] if service["allow"] else []
    # A connection to a database can be quiet for a long time. A UDP exchange is over in a moment.
    for way, wait in (("tcp", "1h"), ("udp", "60s")):
        if service["protocol"] in (way, "both"):
            body = [write_listen(service["port"], way == "udp"), *allow, f"proxy_pass {name};", "proxy_connect_timeout 5s;", f"proxy_timeout {wait};"]
            parts.append(f"server {{\n{indent(chr(10).join(body), 4)}\n}}")
    return "\n".join(parts)


def write_streams(state: dict) -> str:
    """TCP and UDP stand next to `http` in Nginx, so they have a file of their own."""
    services = [write_service(service) for service in state["services"] if service["enabled"]]
    head = "# Written by portslash. Do not edit: the next change replaces this file.\n"
    return head + (f"stream {{\n{indent(chr(10).join(services), 4)}\n}}\n" if services else "")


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
        VARIABLES,
        write_passing_on(HEADERS),
        location(f"= /{RESERVED}", f"proxy_pass {dashboard};", HEADERS),
        location(f"^~ /{RESERVED}/", f"proxy_pass {dashboard};", HEADERS),
        ask_gate(f"/{RESERVED}/_gate", f"{dashboard}/{RESERVED}/api/gate"),
        location("@portslash_login", f"if ($portslash_page) {{ return 302 /{RESERVED}/open$request_uri; }}", "return 401;"),
        *(
            ask_gate(f"/{RESERVED}/_gate/{route['name']}", f"{dashboard}/{RESERVED}/api/gate", route["people"])
            for route in state["routes"] if limited(route) and route["enabled"] and not route["own_address"]
        ),
        LOGIN_DOWN,
        APP_DOWN,
        NO_ACCESS,
        *(write_route(route, settings, passwords) for route in state["routes"] if not route["own_address"]),
        no_root,
    ] if part)
    current = state["address"]
    domain = ask_for or (address.split(current["url"])[0] if current and current["kind"] == "domain" else None)
    upstreams = "".join(f"\n{write_upstream(route)}\n" for route in state["routes"] if route["more"] and route["enabled"])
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
{upstreams}
server {{
{indent(server, 4)}
}}
{write_plain_http(domain) if domain else ""}{write_apps(state, folder, passwords)}"""

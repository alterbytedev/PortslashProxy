"""The rules for routes. Every change goes through `change`, whoever asks: the dashboard or the terminal."""

import copy
import re
import secrets
import subprocess
import time

import address
import backends
from problem import Problem

RESERVED = "portslash"
ACCESS = ("login", "password", "public")
START = {
    "version": 1,
    "settings": {"tunnel_port": 8080, "dashboard_port": 3000, "https_port": None, "access": "login", "max_upload_mb": 50, "timeout": 3600},
    "address": None,
    "pending": None,
    # The domain below which an app can have an address of its own.
    "apps": None,
    "routes": [],
    # TCP and UDP, see streams.py
    "services": [],
    # The ufw rules that portslash added, see firewall.py
    "firewall": [],
}
# What came later, for a route in an older file.
# `people`: the only accounts that get in with "login", besides admins. Empty: every account.
# `more`: the servers besides the first one. `sticky`: a visitor stays on one of them.
# The last four: the defaults are what Nginx did before they could be chosen, and write nothing of their own.
ROUTE_START = {"own_address": False, "people": [], "more": [], "sticky": False, "request_buffering": True, "buffering": False, "connect_timeout": None, "headers": []}
MOST_SERVERS = 10
# Both go into one header for the gate, which has a largest size.
MOST_PEOPLE, MOST_PEOPLE_TEXT = 100, 6000


def show_name(name: str) -> str:
    return f"/{name}"


def read_name(value: object, field: str = "name") -> str:
    if not isinstance(value, str):
        raise Problem("Enter a name.", field)
    name = value.strip().removeprefix("/").removesuffix("/")
    # "" is the route on /
    if name and not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,39}", name):
        raise Problem("Use small letters, numbers and dashes for the name, 40 characters at most.", field)
    if name == RESERVED:
        raise Problem(f"/{RESERVED} is the dashboard. Choose another name.", field)
    return name


def read_number(value: object, field: str, low: int, high: int) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
        raise Problem(f"Enter a whole number from {low} to {high}.", field)
    return value


def read_flag(value: object, field: str) -> bool:
    if not isinstance(value, bool):
        raise Problem("Choose yes or no.", field)
    return value


def read_access(value: object) -> str:
    if value not in ACCESS:
        raise Problem("Choose login, password or public.", "access")
    return str(value)


def read_password(value: object) -> dict:
    user = value.get("user") if isinstance(value, dict) else None
    password = value.get("password") if isinstance(value, dict) else None
    if not isinstance(user, str) or not re.fullmatch(r"[A-Za-z0-9._-]{1,40}", user):
        raise Problem("Use letters, numbers, dots and dashes for the username.", "user")
    if not isinstance(password, str) or not 8 <= len(password) <= 128 or not password.isprintable():
        raise Problem("Use 8 to 128 characters for the password.", "password")
    made = subprocess.run(["openssl", "passwd", "-6", "-stdin"], input=password, capture_output=True, text=True, check=True)
    # The id names the file for Nginx. A new password is a new file, so going back is safe.
    return {"user": user, "hash": made.stdout.strip(), "id": secrets.token_hex(8)}


def read_people(value: object) -> list[str]:
    """Email addresses. They are written into the Nginx settings, so nothing that means something there."""
    if not isinstance(value, list) or not all(isinstance(each, str) for each in value):
        raise Problem("Enter email addresses.", "people")
    people = sorted({each.lower() for each in value})
    for each in people:
        if len(each) > 254 or not re.fullmatch(r"[a-z0-9._+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+", each):
            raise Problem(f"{each[:60]!r} is not an email address that can be used here.", "people")
    if len(people) > MOST_PEOPLE or len(",".join(people)) > MOST_PEOPLE_TEXT:
        raise Problem(f"Choose {MOST_PEOPLE} people at most, and fewer when their addresses are very long.", "people")
    return people


def read_server(text: object, settings: dict, field: str) -> dict:
    try:
        scheme, host, port = backends.parse(text)
        ip = backends.look_up(host)
    except Problem as problem:
        raise Problem(str(problem), field) from None
    if backends.is_local(ip) and port in own_ports(settings):
        raise Problem(f"Port {port} belongs to portslash itself.", field)
    return {"backend": f"{scheme}://{host}:{port}", "scheme": scheme, "host": host, "port": port, "address": ip}


def servers(route: dict) -> list[dict]:
    """Every server behind a route, the first one included."""
    return [route, *route["more"]]


def read_more(value: object, settings: dict) -> list[dict]:
    if not isinstance(value, list):
        raise Problem("Enter the other servers as a list.", "more")
    if len(value) >= MOST_SERVERS:
        raise Problem(f"A route has {MOST_SERVERS} servers at most.", "more")
    return [read_server(each, settings, "more") for each in value]


def check_servers(route: dict) -> None:
    """After every change of the first server or of the others."""
    listed = [each["backend"] for each in servers(route)]
    if len(set(listed)) < len(listed):
        raise Problem("A server is in this route twice.", "more")
    if len({each["scheme"] for each in servers(route)}) > 1:
        raise Problem("The servers of a route are all http or all https.", "more")


MOST_HEADERS = 20
# Visible ASCII and spaces, without what means something to Nginx: ; { } " ' $ and \
HEADER_VALUE = re.compile(r"""(?:(?![;{}"'$\\])[ -~]){1,500}""")
# What portslash sets itself, says who the visitor is, or changes how the request is read.
KEPT_HEADERS = {
    "host", "connection", "upgrade", "keep-alive", "te", "trailer", "transfer-encoding", "content-length", "expect",
    "cookie", "authorization", "x-real-ip", "forwarded",
}  # fmt: skip
KEPT_PREFIXES = ("x-forwarded-", "x-portslash-", "proxy-")


def read_headers(value: object) -> list[dict]:
    """Extra headers for the app. Written into the Nginx settings, so nothing that could end the line or start a new one."""
    if not isinstance(value, list) or not all(isinstance(each, dict) for each in value):
        raise Problem("Enter the headers as a list.", "headers")
    if len(value) > MOST_HEADERS:
        raise Problem(f"An app gets {MOST_HEADERS} extra headers at most.", "headers")
    found, seen = [], set()
    for each in value:
        name, text = each.get("name"), each.get("value")
        if not isinstance(name, str) or not re.fullmatch(r"[A-Za-z][A-Za-z0-9-]{0,63}", name):
            raise Problem("A header name has letters, numbers and dashes, such as X-Api-Key.", "headers")
        lower = name.lower()
        if lower in KEPT_HEADERS or lower.startswith(KEPT_PREFIXES):
            raise Problem(f"portslash looks after {name} itself, so it cannot be changed here.", "headers")
        if lower in seen:
            raise Problem(f"{name} is in the list twice.", "headers")
        seen.add(lower)
        # Checked before spaces are taken off, so a line break at the end is refused too.
        if not isinstance(text, str) or not HEADER_VALUE.fullmatch(text) or not text.strip():
            raise Problem(f"The value of {name} is empty, longer than 500 characters, or has a line break or one of ; {{ }} \" ' $ \\", "headers")
        found.append({"name": name, "value": text.strip()})
    return found


def find(state: dict, value: object) -> dict:
    name = read_name(value)
    for route in state["routes"]:
        if route["name"] == name:
            return route
    raise Problem(f"There is no route {show_name(name)}.", "name")


def claim(state: dict, name: str) -> list[str]:
    """Makes sure a name is free. An old address that only redirects gives way."""
    if any(route["name"] == name for route in state["routes"]):
        raise Problem(f"{show_name(name)} exists already.", "name")
    warnings = []
    for route in state["routes"]:
        if name in route["old_names"]:
            route["old_names"].remove(name)
            warnings.append(f"{show_name(name)} no longer redirects to {show_name(route['name'])}.")
    return warnings


def check_own_address(state: dict, route: dict) -> None:
    """An app on https://name.example.com, for every way in which a name, a place or the domain changes."""
    if not route["own_address"]:
        return
    if not state["apps"]:
        raise Problem("Choose the domain for apps first, under Settings > Server.", "own_address")
    if not route["name"] or route["name"].endswith("-"):
        raise Problem("An address of its own needs a name that ends with a letter or a number.", "name")
    if state["address"] and address.split(state["address"]["url"])[0] == address.app_host(state["apps"], route["name"]):
        raise Problem("That is the address of the dashboard. Choose another name.", "name")
    route["keep_prefix"] = False


def own_ports(settings: dict) -> set[int]:
    return {settings["tunnel_port"], settings["dashboard_port"], settings["https_port"]} - {None}


def set_fields(state: dict, route: dict, request: dict) -> list[str]:
    settings = state["settings"]
    if "backend" in request:
        route.update(read_server(request["backend"], settings, "backend"))
    if "more" in request:
        route["more"] = read_more(request["more"], settings)
    if "sticky" in request:
        route["sticky"] = read_flag(request["sticky"], "sticky")
    check_servers(route)
    if "access" in request:
        route["access"] = read_access(request["access"])
    password = request.get("password")
    # Only the username that it has: the password stays.
    if password is not None and not (route["password"] and password == {"user": route["password"]["user"]}):
        route["password"] = read_password(password)
    if route["access"] != "password":
        route["password"] = None
    elif not route["password"]:
        raise Problem("This kind of access needs a username and password.", "password")
    if "people" in request:
        route["people"] = read_people(request["people"])
    if "keep_prefix" in request:
        route["keep_prefix"] = read_flag(request["keep_prefix"], "keep_prefix")
    # None goes back to the setting for all routes.
    if "own_address" in request:
        own = read_flag(request["own_address"], "own_address")
        if own != route["own_address"]:
            # The old names were in the other place.
            route.update(own_address=own, old_names=[])
    if "max_upload_mb" in request:
        value = request["max_upload_mb"]
        route["max_upload_mb"] = None if value is None else read_number(value, "max_upload_mb", 1, 100_000)
    if "timeout" in request:
        value = request["timeout"]
        route["timeout"] = None if value is None else read_number(value, "timeout", 1, 86_400)
    for flag in ("request_buffering", "buffering"):
        if flag in request:
            route[flag] = read_flag(request[flag], flag)
    if "connect_timeout" in request:
        value = request["connect_timeout"]
        # Nginx cannot wait much longer than this for a connection.
        route["connect_timeout"] = None if value is None else read_number(value, "connect_timeout", 1, 75)
    if "headers" in request:
        route["headers"] = read_headers(request["headers"])
    if "enabled" in request:
        route["enabled"] = read_flag(request["enabled"], "enabled")
        if route["enabled"] and route["expires_at"] and route["expires_at"] <= time.time():
            route["expires_at"] = None
    if "expires_in" in request:
        seconds = request["expires_in"]
        route["expires_at"] = None if seconds is None else int(time.time()) + read_number(seconds, "expires_in", 60, 366 * 86_400)

    warnings = []
    if request.get("people") and route["access"] != "login":
        warnings.append('The list of people only counts with "Require login".')
    for server in servers(route):
        if not backends.is_local(server["address"]):
            continue
        if route["access"] != "public" and backends.is_open_to_network(server["port"]):
            warnings.append(
                f"Port {server['port']} can also be reached directly from the network, without this protection. "
                "Let the app listen on 127.0.0.1, or close the port in the firewall."
            )
        # Between several servers, Nginx reaches "localhost" as 127.0.0.1.
        if route["more"] and server["address"] == "localhost" and not backends.is_up("127.0.0.1", server["port"]) and backends.is_up("::1", server["port"]):
            warnings.append(f"Port {server['port']} only answers on [::1]. Enter that server as [::1]:{server['port']}.")
    return warnings


def add(state: dict, request: dict) -> tuple[dict, list[str]]:
    name = read_name(request.get("name"))
    warnings = claim(state, name)
    route = {
        "name": name, "access": state["settings"]["access"], "password": None, "keep_prefix": False, "enabled": True,
        "max_upload_mb": None, "timeout": None, "expires_at": None, "old_names": [], **ROUTE_START,
    }
    warnings += set_fields(state, route, {"backend": None, **request})
    check_own_address(state, route)
    state["routes"].append(route)
    state["routes"].sort(key=lambda each: each["name"])
    return route, warnings


def edit(state: dict, request: dict) -> tuple[dict, list[str]]:
    route = find(state, request.get("name"))
    warnings = set_fields(state, route, request)
    if "new_name" in request:
        warnings += rename(state, request)[1]
    check_own_address(state, route)
    return route, warnings


def rename(state: dict, request: dict) -> tuple[dict, list[str]]:
    route = find(state, request.get("name"))
    old, new = route["name"], read_name(request.get("new_name"), "new_name")
    if new == old:
        return route, []
    redirect = read_flag(request.get("redirect", True), "redirect")
    warnings = [] if new in route["old_names"] else claim(state, new)
    route["old_names"] = [name for name in route["old_names"] if name != new]
    if not redirect:
        route["old_names"] = []
    # Everything is below /, so an old route there cannot send people on.
    elif old:
        route["old_names"].append(old)
    route["name"] = new
    check_own_address(state, route)
    state["routes"].sort(key=lambda each: each["name"])
    return route, warnings


def remove(state: dict, request: dict) -> tuple[dict, list[str]]:
    route = find(state, request.get("name"))
    state["routes"].remove(route)
    return route, []


def save_settings(state: dict, request: dict) -> tuple[None, list[str]]:
    settings = state["settings"]
    if "access" in request:
        settings["access"] = read_access(request["access"])
    for field, low, high in (("tunnel_port", 1, 65_535), ("dashboard_port", 1, 65_535), ("https_port", 1, 65_535), ("max_upload_mb", 1, 100_000), ("timeout", 1, 86_400)):
        if field in request:
            settings[field] = read_number(request[field], field, low, high)
    if len(own_ports(settings)) < (3 if settings["https_port"] else 2):
        raise Problem("The tunnel, https and the dashboard each need a port of their own.", "tunnel_port")
    for route in state["routes"]:
        for server in servers(route):
            if backends.is_local(server["address"]) and server["port"] in own_ports(settings):
                raise Problem(f"{show_name(route['name'])} uses port {server['port']} already.", "tunnel_port")
    for service in state["services"]:
        if service["port"] in own_ports(settings):
            raise Problem(f"The service {service['name']} uses port {service['port']} already.", "tunnel_port")
    return None, []


def set_apps(state: dict, request: dict) -> tuple[None, list[str]]:
    """The domain for apps. Without `domain` it goes away."""
    apps = address.read_apps(request.get("kind"), request["domain"], state["settings"]["https_port"]) if request.get("domain") else None
    used = [route["name"] for route in state["routes"] if route["own_address"]]
    before = state["apps"]
    if before and apps and (before["domain"], before["kind"]) == (apps["domain"], apps["kind"]):
        return None, []
    if used and before:
        raise Problem(f"These apps use {before['domain']}: {', '.join(used)}. Put them below a path or delete them first.", "domain")
    state["apps"] = apps
    return None, []


def tick(state: dict, _request: dict) -> tuple[None, list[str]]:
    """Every minute: closes what has expired, goes back from an address that nobody opened, and follows a backend that moved."""
    if state["pending"] and state["pending"]["until"] <= time.time():
        state["address"], state["pending"] = state["pending"]["before"], None
    for route in state["routes"]:
        if route["enabled"] and route["expires_at"] and route["expires_at"] <= time.time():
            route["enabled"] = False
        for server in servers(route):
            try:
                server["address"] = backends.look_up(server["host"])
            except Problem:
                pass  # The name service is away for a moment, or the machine is. The last address stays.
    for server in (server for service in state["services"] for server in service["servers"]):
        try:
            server["address"] = backends.look_up(server["host"])
        except Problem:
            pass
    return None, []


def show_all(state: dict) -> dict:
    """A backup. With the scrambled passwords, or it could not put them back."""
    keep = ("name", "backend", "access", "people", "own_address", "keep_prefix", "enabled", "max_upload_mb", "timeout", "old_names", "sticky", "request_buffering", "buffering", "connect_timeout", "headers")
    routes = [
        {**{key: route[key] for key in keep}, "more": [each["backend"] for each in route["more"]], "password": route["password"] and {key: route["password"][key] for key in ("user", "hash")}}
        for route in state["routes"]
    ]
    return {"portslash": 1, "settings": {key: state["settings"][key] for key in ("access", "max_upload_mb", "timeout")}, "routes": routes}


def read_hash(value: object) -> dict:
    user, scrambled = (value.get("user"), value.get("hash")) if isinstance(value, dict) else (None, None)
    if not isinstance(scrambled, str) or not re.fullmatch(r"\$6\$[./A-Za-z0-9]{1,16}\$[./A-Za-z0-9]{86}", scrambled):
        raise Problem("A password in this file is damaged.")
    if not isinstance(user, str) or not re.fullmatch(r"[A-Za-z0-9._-]{1,40}", user):
        raise Problem("A username in this file is damaged.")
    return {"user": user, "hash": scrambled, "id": secrets.token_hex(8)}


def load_all(state: dict, request: dict) -> tuple[None, list[str]]:
    """Puts a backup back. A route with a name that is here already is replaced; others stay."""
    file = request.get("file")
    listed = file.get("routes") if isinstance(file, dict) and file.get("portslash") == 1 else None
    if not isinstance(listed, list) or not all(isinstance(each, dict) for each in listed):
        raise Problem("This is not a backup of portslash.", "file")
    if isinstance(file.get("settings"), dict):
        save_settings(state, {key: file["settings"][key] for key in ("access", "max_upload_mb", "timeout") if key in file["settings"]})
    warnings: list[str] = []
    for each in listed:
        name = read_name(each.get("name"))
        state["routes"] = [route for route in state["routes"] if route["name"] != name]
        try:
            fields = {key: each[key] for key in ("backend", "more", "sticky", "people", "own_address", "keep_prefix", "enabled", "max_upload_mb", "timeout", "request_buffering", "buffering", "connect_timeout", "headers") if key in each}
            route, notes = add(state, {"name": name, "access": "public", **fields})
            route["access"] = read_access(each.get("access"))
            route["password"] = read_hash(each.get("password")) if route["access"] == "password" else None
            for old in each.get("old_names") or []:
                old = read_name(old)
                if old and old not in route["old_names"] and not any(old in [other["name"], *other["old_names"]] for other in state["routes"]):
                    route["old_names"].append(old)
        except Problem as problem:
            raise Problem(f"{show_name(name)}: {problem}", "file") from None
        warnings += notes
    return None, warnings


ACTIONS = {"add": add, "edit": edit, "rename": rename, "remove": remove, "settings": save_settings, "tick": tick, "import": load_all, "apps": set_apps}


def change(state: dict, request: dict) -> tuple[dict, dict | None, list[str]]:
    """The new state, the route it is about and warnings. The old state is left alone."""
    new = copy.deepcopy(state)
    route, warnings = ACTIONS[request["action"]](new, request)
    return new, route, warnings


def for_people(route: dict) -> dict:
    """A route without the secret of its password."""
    more = [each["backend"] for each in route["more"]]
    return {**route, "more": more, "password": route["password"] and {"user": route["password"]["user"]}}

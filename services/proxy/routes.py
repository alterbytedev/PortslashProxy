"""The rules for routes. Every change goes through `change`, whoever asks: the dashboard or the terminal."""

import copy
import re
import secrets
import subprocess
import time

import backends
from problem import Problem

RESERVED = "portslash"
ACCESS = ("login", "password", "public")
START = {
    "version": 1,
    "settings": {"tunnel_port": 8080, "dashboard_port": 3000, "access": "login", "max_upload_mb": 50, "timeout": 3600},
    "routes": [],
}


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


def set_fields(state: dict, route: dict, request: dict) -> list[str]:
    settings = state["settings"]
    if "backend" in request:
        scheme, host, port = backends.parse(request["backend"])
        address = backends.look_up(host)
        if backends.is_local(address) and port in (settings["tunnel_port"], settings["dashboard_port"]):
            raise Problem(f"Port {port} belongs to portslash itself.", "backend")
        route.update(backend=f"{scheme}://{host}:{port}", scheme=scheme, host=host, port=port, address=address)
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
    if "keep_prefix" in request:
        route["keep_prefix"] = read_flag(request["keep_prefix"], "keep_prefix")
    # None goes back to the setting for all routes.
    if "max_upload_mb" in request:
        value = request["max_upload_mb"]
        route["max_upload_mb"] = None if value is None else read_number(value, "max_upload_mb", 1, 100_000)
    if "timeout" in request:
        value = request["timeout"]
        route["timeout"] = None if value is None else read_number(value, "timeout", 1, 86_400)
    if "enabled" in request:
        route["enabled"] = read_flag(request["enabled"], "enabled")
        if route["enabled"] and route["expires_at"] and route["expires_at"] <= time.time():
            route["expires_at"] = None
    if "expires_in" in request:
        seconds = request["expires_in"]
        route["expires_at"] = None if seconds is None else int(time.time()) + read_number(seconds, "expires_in", 60, 366 * 86_400)

    if route["access"] != "public" and backends.is_local(route["address"]) and backends.is_open_to_network(route["port"]):
        return [
            f"Port {route['port']} can also be reached directly from the network, without this protection. "
            "Let the app listen on 127.0.0.1, or close the port in the firewall."
        ]
    return []


def add(state: dict, request: dict) -> tuple[dict, list[str]]:
    name = read_name(request.get("name"))
    warnings = claim(state, name)
    route = {
        "name": name, "access": state["settings"]["access"], "password": None, "keep_prefix": False, "enabled": True,
        "max_upload_mb": None, "timeout": None, "expires_at": None, "old_names": [],
    }
    warnings += set_fields(state, route, {"backend": None, **request})
    state["routes"].append(route)
    state["routes"].sort(key=lambda each: each["name"])
    return route, warnings


def edit(state: dict, request: dict) -> tuple[dict, list[str]]:
    route = find(state, request.get("name"))
    warnings = set_fields(state, route, request)
    if "new_name" in request:
        warnings += rename(state, request)[1]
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
    for field, low, high in (("tunnel_port", 1, 65_535), ("dashboard_port", 1, 65_535), ("max_upload_mb", 1, 100_000), ("timeout", 1, 86_400)):
        if field in request:
            settings[field] = read_number(request[field], field, low, high)
    if settings["tunnel_port"] == settings["dashboard_port"]:
        raise Problem("Nginx and the dashboard each need a port of their own.", "tunnel_port")
    for route in state["routes"]:
        if backends.is_local(route["address"]) and route["port"] in (settings["tunnel_port"], settings["dashboard_port"]):
            raise Problem(f"{show_name(route['name'])} uses port {route['port']} already.", "tunnel_port")
    return None, []


def tick(state: dict, _request: dict) -> tuple[None, list[str]]:
    """Every minute: closes what has expired, and follows a backend whose name points to another address."""
    for route in state["routes"]:
        if route["enabled"] and route["expires_at"] and route["expires_at"] <= time.time():
            route["enabled"] = False
        try:
            route["address"] = backends.look_up(route["host"])
        except Problem:
            pass  # The name service is away for a moment, or the machine is. The last address stays.
    return None, []


ACTIONS = {"add": add, "edit": edit, "rename": rename, "remove": remove, "settings": save_settings, "tick": tick}


def change(state: dict, request: dict) -> tuple[dict, dict | None, list[str]]:
    """The new state, the route it is about and warnings. The old state is left alone."""
    new = copy.deepcopy(state)
    route, warnings = ACTIONS[request["action"]](new, request)
    return new, route, warnings


def for_people(route: dict) -> dict:
    """A route without the secret of its password."""
    return {**route, "password": route["password"] and {"user": route["password"]["user"]}}

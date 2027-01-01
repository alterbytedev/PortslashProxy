"""The rules for TCP and UDP services: a port of this server that leads to one or more servers, without HTTP."""

import copy
import ipaddress
import subprocess

import backends
import firewall
from problem import Problem
from routes import MOST_SERVERS, own_ports, read_flag, read_name, read_number

PROTOCOLS = ("tcp", "udp", "both")
# SSH, and what Nginx needs for web apps.
KEPT_PORTS = (22, 80, 443)
MOST_ALLOWED = 50


def listens(protocol: str) -> tuple[str, ...]:
    return ("tcp", "udp") if protocol == "both" else (protocol,)


def read_service_name(value: object, field: str = "name") -> str:
    name = read_name(value, field)
    if not name:
        raise Problem("Enter a name.", field)
    return name


def read_server(text: object) -> dict:
    # No default port: 80 makes no sense for a database.
    written = str(text or "").strip()
    if not (written.isdigit() or ":" in written.rsplit("]", 1)[-1]) or "/" in written:
        raise Problem("Enter each server with its port, such as 5432 or 192.168.1.20:5432.", "servers")
    try:
        _, host, port = backends.parse(written)
        ip = backends.look_up(host)
    except Problem as problem:
        raise Problem(str(problem), "servers") from None
    return {"host": host, "port": port, "address": ip}


def read_servers(value: object) -> list[dict]:
    if not isinstance(value, list) or not value:
        raise Problem("Enter at least one server.", "servers")
    if len(value) > MOST_SERVERS:
        raise Problem(f"A service has {MOST_SERVERS} servers at most.", "servers")
    servers = [read_server(each) for each in value]
    if len({(each["host"], each["port"]) for each in servers}) < len(servers):
        raise Problem("A server is in this service twice.", "servers")
    return servers


def read_allow(value: object) -> list[str]:
    """IP addresses and ranges. Written back by Python, so nothing else reaches the Nginx settings."""
    if not isinstance(value, list) or not all(isinstance(each, str) for each in value):
        raise Problem("Enter IP addresses.", "allow")
    found = set()
    for each in value:
        try:
            if "%" in each:
                raise ValueError
            found.add(str(ipaddress.ip_network(each.strip(), strict=False)))
        except ValueError:
            raise Problem(f"{each[:60]!r} is not an IP address or a range such as 203.0.113.0/24.", "allow") from None
    if len(found) > MOST_ALLOWED:
        raise Problem(f"Enter {MOST_ALLOWED} addresses or ranges at most.", "allow")
    return sorted(found)


def is_taken(protocol: str, port: int) -> bool:
    """Whether a program on this server listens there already."""
    try:
        return bool(subprocess.run(["ss", "-ltnH" if protocol == "tcp" else "-lunH", f"sport = :{port}"], capture_output=True, text=True, timeout=5).stdout.strip())
    except (OSError, subprocess.TimeoutExpired):
        return False


def check_targets(state: dict, service: dict) -> None:
    """A server on this machine that is portslash itself, or a public port of a service."""
    own = own_ports(state["settings"])
    public = {each["port"] for each in [*state["services"], service]}
    for server in service["servers"]:
        if not (backends.is_local(server["address"]) or server["address"] == backends.own_ip()):
            continue
        # The port of the tunnel believes what it is told about who the visitor is.
        if server["port"] in own:
            raise Problem(f"Port {server['port']} belongs to portslash itself.", "servers")
        # Nginx would pass each connection on to itself, until it has no room for any other.
        if server["port"] in public:
            raise Problem(f"Port {server['port']} is a public port of a service, so this would go round in circles. Enter the port where the program listens.", "servers")


def check_port(state: dict, service: dict, before: dict | None) -> None:
    port = service["port"]
    if service["enabled"] and port < firewall.lowest_port():
        raise Problem(f"Nginx runs without root here, so use port {firewall.lowest_port()} or higher.", "port")
    if port in KEPT_PORTS or port in own_ports(state["settings"]):
        raise Problem(f"Port {port} is kept for SSH, web apps or portslash. Choose another one.", "port")
    # What Nginx holds for this service now is not taken by somebody else.
    held = {(way, before["port"]) for way in listens(before["protocol"])} if before and before["enabled"] else set()
    for way in listens(service["protocol"]):
        for other in state["services"]:
            if other is not service and other["port"] == port and way in listens(other["protocol"]):
                raise Problem(f"The service {other['name']} uses port {port} already.", "port")
        if service["enabled"] and (way, port) not in held and is_taken(way, port):
            raise Problem(f"Another program on this server uses port {port}. Choose another public port.", "port")


def find(state: dict, value: object) -> dict:
    name = read_service_name(value)
    for service in state["services"]:
        if service["name"] == name:
            return service
    raise Problem(f"There is no service {name}.", "name")


def set_fields(state: dict, service: dict, request: dict, before: dict | None) -> list[str]:
    if "protocol" in request:
        if request["protocol"] not in PROTOCOLS:
            raise Problem("Choose TCP, UDP or both.", "protocol")
        service["protocol"] = request["protocol"]
    if "port" in request:
        service["port"] = read_number(request["port"], "port", 1, 65_535)
    if "servers" in request:
        service["servers"] = read_servers(request["servers"])
    # Open to everyone only when that is said, never because a list was left empty.
    if request.get("anyone") is True:
        service["allow"] = []
    elif "allow" in request:
        service["allow"] = read_allow(request["allow"])
        if not service["allow"]:
            raise Problem("Enter at least one IP address, or choose that anyone can connect.", "allow")
    if "enabled" in request:
        service["enabled"] = read_flag(request["enabled"], "enabled")
    check_port(state, service, before)
    check_targets(state, service)

    if not service["enabled"]:
        return []
    # With ufw, portslash opens the port itself.
    warnings = [] if firewall.kind() == "ufw" else [f"Open port {service['port']} in the firewall of this server or your cloud, if it has one."]
    for server in service["servers"]:
        if service["allow"] and backends.is_local(server["address"]) and backends.is_open_to_network(server["port"]):
            warnings.append(f"Port {server['port']} can also be reached directly from the network, past the list of IP addresses.")
    return warnings


def add(state: dict, request: dict, before: dict | None = None) -> tuple[dict, list[str]]:
    """`before`: the service of that name which this one replaces, and whose port Nginx holds."""
    name = read_service_name(request.get("name"))
    if any(each["name"] == name for each in state["services"]):
        raise Problem(f"The service {name} exists already.", "name")
    if request.get("anyone") is not True and not request.get("allow"):
        raise Problem("Enter at least one IP address, or choose that anyone can connect.", "allow")
    service = {"name": name, "protocol": "tcp", "allow": [], "enabled": True}
    warnings = set_fields(state, service, {"port": None, "servers": None, **request}, before)
    state["services"].append(service)
    state["services"].sort(key=lambda each: each["name"])
    return service, warnings


def edit(state: dict, request: dict) -> tuple[dict, list[str]]:
    service = find(state, request.get("name"))
    before = copy.deepcopy(service)
    if "new_name" in request:
        new = read_service_name(request["new_name"], "new_name")
        if any(each is not service and each["name"] == new for each in state["services"]):
            raise Problem(f"The service {new} exists already.", "new_name")
        service["name"] = new
        state["services"].sort(key=lambda each: each["name"])
    return service, set_fields(state, service, request, before)


def remove(state: dict, request: dict) -> tuple[dict, list[str]]:
    service = find(state, request.get("name"))
    state["services"].remove(service)
    return service, []


ACTIONS = {"service-add": add, "service-edit": edit, "service-remove": remove}


def write_address(host: str, port: int) -> str:
    return f"{host}:{port}"


def for_people(service: dict) -> dict:
    return {**service, "servers": [write_address(each["host"], each["port"]) for each in service["servers"]]}


def show_all(state: dict) -> list[dict]:
    return [for_people(service) for service in state["services"]]


def load_all(state: dict, listed: object) -> list[str]:
    """Puts the services of a backup back. One with a name that is here already is replaced."""
    if listed is None:
        return []
    if not isinstance(listed, list) or not all(isinstance(each, dict) for each in listed):
        raise Problem("This is not a backup of portslash.", "file")
    warnings: list[str] = []
    for each in listed:
        name = read_service_name(each.get("name"), "file")
        before = next((service for service in state["services"] if service["name"] == name), None)
        state["services"] = [service for service in state["services"] if service is not before]
        fields = {key: each[key] for key in ("protocol", "port", "servers", "allow", "enabled") if key in each}
        try:
            warnings += add(state, {"name": name, "anyone": each.get("allow") == [], **fields}, before)[1]
        except Problem as problem:
            raise Problem(f"{name}: {problem}", "file") from None
    return warnings


def which_are_up(services: list[dict]) -> dict[str, list[bool]]:
    """Each server of a service that speaks TCP. UDP answers nothing that says it is there."""
    return {
        service["name"]: [backends.is_up(server["address"], server["port"]) for server in service["servers"]]
        for service in services if service["protocol"] != "udp"
    }  # fmt: skip

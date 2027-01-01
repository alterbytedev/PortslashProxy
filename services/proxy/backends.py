"""The address of a backend: read it, look it up, refuse the ones that are not safe, and see if it answers."""

import ipaddress
import os
import re
import socket
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from problem import Problem

ADDRESS = re.compile(
    r"(?:(?P<scheme>https?)://)?(?P<host>[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?|\[[0-9A-Fa-f:]+\])(?::(?P<port>[0-9]{1,5}))?/?"
)


def parse(text: object) -> tuple[str, str, int]:
    """`4001`, `localhost:4001` and `https://nas.lan` all work. Gives scheme, host and port."""
    text = str(text or "").strip()
    if re.fullmatch(r"[0-9]+", text):
        text = f"localhost:{text}"
    match = ADDRESS.fullmatch(text)
    if not match:
        raise Problem("Enter where the app runs, such as 4001 or 192.168.1.20:8080, without a path.", "backend")
    scheme = match["scheme"] or "http"
    port = int(match["port"] or (443 if scheme == "https" else 80))
    if not 1 <= port <= 65535:
        raise Problem("A port is a number from 1 to 65535.", "backend")
    return scheme, match["host"].lower(), port


def look_up(host: str) -> str:
    """The IP address Nginx connects to. Nginx itself refuses to start when one name is unknown, so it never gets a name."""
    if host == "localhost":
        return host
    try:
        found = socket.getaddrinfo(host.strip("[]"), None, type=socket.SOCK_STREAM)
    except (OSError, UnicodeError):
        raise Problem(f"{host} cannot be found from this server. Check the name.", "backend") from None
    # IPv4 first: the most likely one to work at home and in an office.
    ip = ipaddress.ip_address(sorted(found, key=lambda entry: entry[0] != socket.AF_INET)[0][4][0].split("%")[0])
    ip = getattr(ip, "ipv4_mapped", None) or ip
    if ip.is_link_local or ip.is_multicast:
        raise Problem(f"{host} is an internal address of the network or cloud, so an app cannot run there.", "backend")
    return f"[{ip}]" if ip.version == 6 else str(ip)


def is_local(address: str) -> bool:
    if address == "localhost":
        return True
    ip = ipaddress.ip_address(address.strip("[]"))
    return ip.is_loopback or ip.is_unspecified


def is_up(address: str, port: int) -> bool:
    try:
        with socket.create_connection((address.strip("[]"), port), timeout=1):
            return True
    except OSError:
        return False


def own_ip() -> str:
    """The address of this server on its network, for what has no web address. Nothing is sent."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        try:
            probe.connect(("192.0.2.1", 9))
            return probe.getsockname()[0]
        except OSError:
            return "127.0.0.1"


def which_are_up(routes: list[dict]) -> dict:
    """`up`: whether a route answers, by its name. `servers`: for a route with several, each of them, the first one first."""
    asked = [(route["name"], server) for route in routes for server in [route, *route["more"]]]
    with ThreadPoolExecutor(max_workers=64) as pool:
        states = pool.map(lambda entry: is_up(entry[1]["address"], entry[1]["port"]), asked)
        found: dict[str, list[bool]] = {}
        for (name, _), state in zip(asked, states):
            found.setdefault(name, []).append(state)
    return {"up": {name: any(states) for name, states in found.items()}, "servers": {name: states for name, states in found.items() if len(states) > 1}}


# Where a program listens when `localhost:port` reaches it, and where to ask it then.
LOCAL = {"127.0.0.1": "127.0.0.1", "0.0.0.0": "127.0.0.1", "*": "127.0.0.1", "[::]": "127.0.0.1", "[::1]": "::1"}
# Far more than a server has. A limit, so that asking them all stays quick.
MOST_PORTS = 100


def speaks_http(host: str, port: int) -> bool:
    """A database or SSH listens too, but is not an app for a browser."""
    try:
        with socket.create_connection((host, port), timeout=0.5) as connection:
            connection.sendall(f"HEAD / HTTP/1.1\r\nHost: localhost:{port}\r\nConnection: close\r\n\r\n".encode())
            return connection.recv(5) == b"HTTP/"
    except OSError:
        return False


def program_name(line: str) -> str:
    """The program in a line of `ss`, or "" when it does not tell."""
    found = re.search(r'\(\("([^"]+)",pid=([0-9]+)', line)
    if not found:
        return ""
    # Node.js calls itself after its main thread. The file that runs says more.
    if found[1] == "MainThread":
        try:
            return Path(os.readlink(f"/proc/{found[2]}/exe")).name
        except OSError:
            return ""
    # A title such as "next-server (v16", which `ss` cuts off.
    return found[1].split(" (")[0]


def running_apps(skip: set[int]) -> list[dict]:
    """The web apps on this server, by port. `skip`: the ports of portslash itself."""
    try:
        lines = subprocess.run(["ss", "-ltnpH"], capture_output=True, text=True, timeout=5).stdout.splitlines()
    except (OSError, subprocess.TimeoutExpired):
        return []
    found: dict[int, tuple[str, str]] = {}
    for columns in (line.split() for line in lines):
        if len(columns) < 4:
            continue
        address, port = columns[3].rsplit(":", 1)
        if address in LOCAL and int(port) not in skip:
            found.setdefault(int(port), (LOCAL[address], program_name(" ".join(columns[5:]))))
    ports = sorted(found)[:MOST_PORTS]
    with ThreadPoolExecutor(max_workers=32) as pool:
        answers = pool.map(lambda port: speaks_http(found[port][0], port), ports)
        return [{"port": port, "program": found[port][1]} for port, web in zip(ports, answers) if web]


def is_open_to_network(port: int) -> bool:
    """Whether others can reach this local port directly, past the sign-in."""
    try:
        lines = subprocess.run(["ss", "-ltnH", f"sport = :{port}"], capture_output=True, text=True, timeout=5).stdout
    except (OSError, subprocess.TimeoutExpired):
        return False
    listening = [line.split()[3].rsplit(":", 1)[0] for line in lines.splitlines() if len(line.split()) > 3]
    return any(address in ("0.0.0.0", "*", "[::]") for address in listening)

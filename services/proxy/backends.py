"""The address of a backend: read it, look it up, refuse the ones that are not safe, and see if it answers."""

import ipaddress
import re
import socket
import subprocess
from concurrent.futures import ThreadPoolExecutor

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
        raise Problem("Enter a backend such as localhost:4001 or http://192.168.1.20:8080, without a path.", "backend")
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
        raise Problem(f"{host} is an internal address of the network or cloud, so it cannot be a backend.", "backend")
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


def which_are_up(routes: list[dict]) -> dict[str, bool]:
    with ThreadPoolExecutor(max_workers=64) as pool:
        states = pool.map(lambda route: is_up(route["address"], route["port"]), routes)
        return dict(zip([route["name"] for route in routes], states))


def is_open_to_network(port: int) -> bool:
    """Whether others can reach this local port directly, past the sign-in."""
    try:
        lines = subprocess.run(["ss", "-ltnH", f"sport = :{port}"], capture_output=True, text=True, timeout=5).stdout
    except (OSError, subprocess.TimeoutExpired):
        return False
    listening = [line.split()[3].rsplit(":", 1)[0] for line in lines.splitlines() if len(line.split()) > 3]
    return any(address in ("0.0.0.0", "*", "[::]") for address in listening)

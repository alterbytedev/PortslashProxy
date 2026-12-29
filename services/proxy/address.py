"""How people reach this server: a domain, its IP address or a tunnel. The routes are the same with each of them."""

import hashlib
import http.client
import ipaddress
import os
import re
import secrets
import shlex
import socket
import subprocess
import time
import urllib.request
from pathlib import Path

from problem import Problem

KINDS = ("ip", "domain", "tunnel")
# A new address goes away again when nobody opens it in time, so a wrong one cannot lock people out.
MINUTES = 2
NAME = re.compile(r"(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]")
# The tests use other places.
CERTIFICATES = Path(os.environ.get("PORTSLASH_CERTIFICATES", "/etc/letsencrypt/live"))
CHALLENGES = Path(os.environ.get("PORTSLASH_CHALLENGES", "/var/lib/portslash/challenges"))
# Only the tests ask somewhere else.
APPS_URL = os.environ.get("PORTSLASH_APPS_URL", "https://{host}")
CERTBOT = shlex.split(os.environ.get("PORTSLASH_CERTBOT", "certbot"))


def read_port(text: str | None, usual: int) -> int:
    port = int(text or usual)
    if not 1 <= port <= 65_535:
        raise Problem("A port is a number from 1 to 65535.", "address")
    return port


def make_url(host: str, port: int) -> str:
    return f"https://{host}" + ("" if port == 443 else f":{port}")


def read(kind: object, value: object, https_port: int | None) -> dict:
    """`https://` in front and a slash at the end may be there or not."""
    if kind not in KINDS:
        raise Problem("Choose ip, domain or tunnel.", "kind")
    text = str(value or "").strip().lower().removesuffix("/").removesuffix("/portslash").removeprefix("https://")
    match = re.fullmatch(r"(\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::([0-9]{1,5}))?", text)
    if not match:
        raise Problem("Enter an address such as apps.example.com, without a path.", "address")
    host, port = match[1], match[2]
    if kind == "ip":
        if not https_port:
            raise Problem("This installation only listens for a tunnel. Run setup.sh for an address of its own.", "address")
        try:
            ipaddress.ip_address(host.strip("[]"))
        except ValueError:
            raise Problem("Enter the IP address of this server, such as 192.168.1.10.", "address") from None
        return {"kind": kind, "url": make_url(host, https_port)}
    if not NAME.fullmatch(host):
        raise Problem("Enter an address such as apps.example.com.", "address")
    return {"kind": kind, "url": make_url(host, read_port(port, 443))}


def split(url: str) -> tuple[str, int]:
    host, _, port = url.removeprefix("https://").rpartition(":") if re.search(r":[0-9]+$", url) else (url.removeprefix("https://"), "", "")
    return host, int(port or 443)


def read_apps(kind: object, value: object, https_port: int | None) -> dict:
    """`tunnel`: https is done before it comes here. `direct`: the names point to this server, and each app gets a certificate."""
    if kind not in ("tunnel", "direct"):
        raise Problem("Choose a tunnel or a public IP address.", "kind")
    domain = str(value or "").strip().lower().removeprefix("https://").removeprefix("*.").removesuffix("/")
    # With the longest name for an app in front, it still has to be a name.
    if not NAME.fullmatch(f"{'a' * 40}.{domain}") or "." not in domain:
        raise Problem("Enter a domain of your own, such as example.com.", "domain")
    if kind == "direct" and https_port != 443:
        raise Problem("Apps with a public IP address need port 443 of this server, which portslash does not have. Use a tunnel.", "kind")
    return {"kind": kind, "domain": domain, "mark": secrets.token_hex(16)}


def app_host(apps: dict, name: str) -> str:
    return f"{name}.{apps['domain']}"


def leads_here(apps: dict, name: str) -> bool:
    """Whether the internet brings this name to this server. DNS cannot tell: behind Cloudflare, all names look the same."""
    request = urllib.request.Request(f"{APPS_URL.format(host=app_host(apps, name))}/.portslash/here", headers={"User-Agent": "portslash"})
    for pause in (0.3, 1, 0):  # Nginx starts its new workers in the background.
        try:
            with urllib.request.urlopen(request, timeout=6) as answer:
                if answer.read(100).decode(errors="replace") == apps["mark"]:
                    return True
        except (OSError, ValueError, http.client.HTTPException):
            pass
        time.sleep(pause)
    return False


def certificate_of(domain: str) -> Path:
    return CERTIFICATES / domain


def ask_certificate(domain: str) -> None:
    """Free, from Let's Encrypt. The timer that comes with certbot renews it."""
    done = subprocess.run(
        [*CERTBOT, "certonly", "--webroot", "-w", str(CHALLENGES), "-d", domain, "--cert-name", domain, "-n", "--agree-tos",
         "--register-unsafely-without-email", "--keep-until-expiring", "--deploy-hook", "systemctl reload nginx"],
        capture_output=True, text=True, timeout=150,
    )  # fmt: skip
    if done.returncode != 0:
        told = re.search(r"Detail: (.+)", done.stdout + done.stderr)
        raise Problem(
            f"There is no certificate for {domain} yet. Let it point to this server and open port 80. "
            + (f"Let's Encrypt says: {told[1].strip()}" if told else "More is in /var/log/letsencrypt/letsencrypt.log"),
            "address",
        )


def check_name(domain: str) -> None:
    try:
        socket.getaddrinfo(domain, 443, type=socket.SOCK_STREAM)
    except (OSError, UnicodeError):
        raise Problem(f"{domain} does not lead anywhere yet. Make an A record with the IP address of this server, then try again.", "address") from None


def make_own_certificate(folder: Path) -> None:
    """For the IP address: encrypted, but nobody vouches for it, so browsers warn."""
    if (folder / "cert.pem").exists():
        return
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    subprocess.run(
        ["openssl", "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "3650",
         "-subj", "/CN=portslash", "-keyout", str(folder / "key.pem"), "-out", str(folder / "cert.pem")],
        check=True, capture_output=True, umask=0o077,
    )  # fmt: skip


def hide(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def wait_for(state: dict, before: dict) -> str:
    """Whoever opens the new address with this token shows that it works."""
    token = secrets.token_urlsafe(24)
    # Several changes in a row go back to the last one that worked.
    known = state["pending"]["before"] if state["pending"] else before
    state["pending"] = {"token": hide(token), "until": int(time.time()) + MINUTES * 60, "before": known}
    return token


def confirm(state: dict, token: object) -> bool:
    pending = state["pending"]
    if not pending or not isinstance(token, str) or not secrets.compare_digest(pending["token"], hide(token)):
        return False
    state["pending"] = None
    return True

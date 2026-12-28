"""How people reach this server: a domain, its IP address or a tunnel. The routes are the same with each of them."""

import hashlib
import ipaddress
import os
import re
import secrets
import shlex
import socket
import subprocess
import time
from pathlib import Path

from problem import Problem

KINDS = ("ip", "domain", "tunnel")
# A new address goes away again when nobody opens it in time, so a wrong one cannot lock people out.
MINUTES = 2
NAME = re.compile(r"(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]")
# The tests use other places.
CERTIFICATES = Path(os.environ.get("PORTSLASH_CERTIFICATES", "/etc/letsencrypt/live"))
CHALLENGES = Path(os.environ.get("PORTSLASH_CHALLENGES", "/var/lib/portslash/challenges"))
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

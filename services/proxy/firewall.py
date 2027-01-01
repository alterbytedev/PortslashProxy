"""The firewall of this server, for TCP and UDP services. portslash changes `ufw`, and only its own rules there."""

import os
import shlex
import subprocess
from pathlib import Path

UFW = shlex.split(os.environ.get("PORTSLASH_UFW", "/usr/sbin/ufw"))
UFW_SETTINGS = Path(os.environ.get("PORTSLASH_UFW_SETTINGS", "/etc/ufw/ufw.conf"))
FIREWALLD = Path(os.environ.get("PORTSLASH_FIREWALLD", "/run/firewalld/firewalld.pid"))


def lowest_port() -> int:
    """Nginx started by root takes every port. Else the system keeps the low ones for root."""
    if set_low := os.environ.get("PORTSLASH_LOWEST_PORT"):
        return int(set_low)
    if os.geteuid() == 0:
        return 1
    try:
        return int(Path("/proc/sys/net/ipv4/ip_unprivileged_port_start").read_text())
    except (OSError, ValueError):
        return 1024


def kind() -> str:
    """`ufw`: portslash opens the ports. `ufw-manual`: it is on, but only root changes it. `firewalld`, or `none`."""
    try:
        if any(line.strip().lower() == "enabled=yes" for line in UFW_SETTINGS.read_text().splitlines()):
            return "ufw" if os.geteuid() == 0 or "PORTSLASH_UFW" in os.environ else "ufw-manual"
    except OSError:
        pass
    return "firewalld" if FIREWALLD.exists() else "none"


def wanted(services: list[dict]) -> set[tuple[str, int, str]]:
    """Who, which port and how: the same as Nginx lets in, never more."""
    return {
        (source, service["port"], way)
        for service in services if service["enabled"]
        for way in (("tcp", "udp") if service["protocol"] == "both" else (service["protocol"],))
        for source in service["allow"] or ["any"]
    }  # fmt: skip


def write_rule(source: str, port: int, way: str) -> list[str]:
    # As `ufw show added` writes it: without /32 or /128, and short for everyone.
    source = source.removesuffix("/32") if "." in source else source.removesuffix("/128")
    if source == "any":
        return ["allow", f"{port}/{way}"]
    return ["allow", "from", source, "to", "any", "port", str(port), "proto", way]


def run(*words: str) -> str:
    done = subprocess.run([*UFW, *words], capture_output=True, text=True, timeout=30)
    if done.returncode != 0:
        raise OSError(done.stderr.strip() or done.stdout.strip())
    return done.stdout


def sync(state: dict, services: list[dict] | None = None) -> list[str]:
    """
    Opens what the services need, and closes what portslash opened and nothing needs now. `state["firewall"]` is what
    portslash opened: a rule that was there already is somebody else's, and is never removed. Gives warnings.
    """
    want = wanted(state["services"] if services is None else services)
    mine = {tuple(rule) for rule in state.get("firewall", [])}
    # Rules that are no longer needed go also when ufw was turned off since.
    add = want - mine if kind() == "ufw" else set()
    warnings: list[str] = []
    if not add and not mine - want:
        return warnings
    try:
        there = {line.split(" comment ")[0] for line in run("show", "added").splitlines()}
        for rule in sorted(mine - want):
            run("delete", *write_rule(*rule))
            mine.discard(rule)
        for rule in sorted(add):
            words = write_rule(*rule)
            if " ".join(["ufw", *words]) not in there:
                run(*words, "comment", "portslash")
                mine.add(rule)
    except (OSError, subprocess.TimeoutExpired) as problem:
        warnings.append(f"ufw could not be changed, so open or close the port yourself: {str(problem)[:200]}")
    state["firewall"] = sorted(list(rule) for rule in mine)
    return warnings

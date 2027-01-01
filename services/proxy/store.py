"""Keeps the routes on disk and puts them in Nginx. A change that Nginx refuses leaves everything as it was."""

import copy
import fcntl
import json
import os
import re
import shlex
import shutil
import subprocess
from pathlib import Path

import address
import backends
import firewall
import nginx
import routes
import streams
import wizard
from problem import Problem

# The tests use other places. The service runs without these, so nobody can move them from outside.
FOLDER = Path(os.environ.get("PORTSLASH_FOLDER", "/etc/portslash"))
CONFIG = Path(os.environ.get("PORTSLASH_CONFIG", "/etc/nginx/conf.d/portslash.conf"))
TEST = shlex.split(os.environ.get("PORTSLASH_NGINX_TEST", "/usr/sbin/nginx -t"))
RELOAD = shlex.split(os.environ.get("PORTSLASH_NGINX_RELOAD", "systemctl reload-or-restart nginx"))
# The settings of the dashboard, which only reads them when it starts.
DASHBOARD = Path(os.environ.get("PORTSLASH_DASHBOARD_ENV", "/opt/portslash/.env"))
RESTART = shlex.split(os.environ.get("PORTSLASH_DASHBOARD_RESTART", "systemd-run --quiet --collect --on-active=2 --timer-property=AccuracySec=100ms systemctl restart portslash"))
# TCP and UDP. setup.sh makes Nginx read the file with them, by the second one: without it there are none.
STREAMS = Path(os.environ.get("PORTSLASH_STREAMS", "/etc/portslash/stream.conf"))
STREAMS_INCLUDE = Path(os.environ.get("PORTSLASH_STREAMS_INCLUDE", "/etc/nginx/modules-enabled/90-portslash-stream.conf"))
STATE = FOLDER / "routes.json"
PASSWORDS = FOLDER / "passwords"
NGINX_GROUP = "www-data"


def replace(path: Path, text: str, mode: int) -> None:
    """All of the new file or all of the old one, also when the power goes."""
    part = path.with_name(path.name + ".part")
    part.unlink(missing_ok=True)
    with open(os.open(part, os.O_WRONLY | os.O_CREAT | os.O_EXCL, mode), "w") as file:
        file.write(text)
        file.flush()
        os.fsync(file.fileno())
    os.replace(part, path)


def load() -> dict:
    if not STATE.exists():
        return copy.deepcopy(routes.START)
    state = json.loads(STATE.read_text())
    # A setting that came later is not in an older file.
    return {
        **copy.deepcopy(routes.START), **state,
        "settings": {**routes.START["settings"], **state["settings"]},
        "routes": [{**routes.ROUTE_START, **route} for route in state["routes"]],
    }  # fmt: skip


def give_to_nginx(path: Path) -> None:
    if os.geteuid() == 0:
        shutil.chown(path, "root", NGINX_GROUP)


def write_passwords(state: dict) -> set[str]:
    PASSWORDS.mkdir(exist_ok=True, mode=0o750)
    give_to_nginx(PASSWORDS)
    wanted = {route["password"]["id"]: route["password"] for route in state["routes"] if route["password"]}
    for name, password in wanted.items():
        if not (PASSWORDS / name).exists():
            replace(PASSWORDS / name, f"{password['user']}:{password['hash']}\n", 0o640)
            give_to_nginx(PASSWORDS / name)
    return set(wanted)


def apply(state: dict, ask_for: str | None = None) -> None:
    files = [CONFIG, *([STREAMS] if STREAMS_INCLUDE.exists() else [])]
    before = {file: file.read_text() if file.exists() else None for file in files}

    def go_back() -> None:
        for file, text in before.items():
            if text is None:
                file.unlink(missing_ok=True)
            else:
                replace(file, text, 0o600)

    used = write_passwords(state)
    if state["settings"]["https_port"] or (state["apps"] and state["apps"]["kind"] == "direct"):
        address.make_own_certificate(FOLDER / "tls")
    # Only root reads it: it has the addresses of people.
    replace(CONFIG, nginx.write_config(state, FOLDER, ask_for), 0o600)
    try:
        if STREAMS in files:
            replace(STREAMS, nginx.write_streams(state), 0o600)
        test = subprocess.run(TEST, capture_output=True, text=True, timeout=30)
        if test.returncode != 0:
            taken = re.search(r"bind\(\) to \S*:([0-9]+) failed", test.stderr)
            if taken:
                raise Problem(f"Another program uses port {taken[1]}, so nothing was changed.")
            raise Problem(f"Nginx refuses its settings, so nothing was changed:\n{test.stderr.strip()}")
        reload = subprocess.run(RELOAD, capture_output=True, text=True, timeout=60)
        if reload.returncode != 0:
            raise Problem(f"Nginx does not reload, so nothing was changed:\n{reload.stderr.strip()}")
        replace(STATE, json.dumps(state, indent=2) + "\n", 0o600)
    except BaseException:
        go_back()
        raise
    for file in PASSWORDS.iterdir():
        if file.name not in used:
            file.unlink()


def tell_dashboard(url: str) -> None:
    """The dashboard has to know its address: for links, passkeys and where people go after signing in."""
    if not DASHBOARD.exists():
        return
    old = DASHBOARD.read_text()
    text = re.sub(r"(?m)^APP_URL=.*\n?", "", old) + f"APP_URL='{url}'\n"
    owner = DASHBOARD.stat()
    replace(DASHBOARD, text, owner.st_mode & 0o777)
    if os.geteuid() == 0:
        os.chown(DASHBOARD, owner.st_uid, owner.st_gid)
    subprocess.run(RESTART, check=True, capture_output=True, timeout=30)


def ask_app_certificates(state: dict) -> None:
    """Port 80 answers for the whole domain already, so this comes before the change: when it fails, nothing changed."""
    if not state["apps"] or state["apps"]["kind"] != "direct":
        return
    for route in state["routes"]:
        host = address.app_host(state["apps"], route["name"])
        if route["own_address"] and not (address.certificate_of(host) / "fullchain.pem").exists():
            address.check_name(host)
            address.ask_certificate(host)


def warn_when_elsewhere(state: dict, name: str) -> list[str]:
    if address.leads_here(state["apps"], name):
        return []
    host = address.app_host(state["apps"], name)
    return [f"https://{host}/ does not lead to this server. Does the tunnel or the DNS record *.{state['apps']['domain']} work, and is {host} not used for something else?"]


def set_address(state: dict, request: dict) -> dict:
    """`sure`: from the terminal or the installation, where nobody can lock themselves out."""
    wanted = address.read(request.get("kind"), request.get("address"), state["settings"]["https_port"])
    if wanted == state["address"]:
        return {"url": wanted["url"], "token": None}
    new = copy.deepcopy(state)
    host = address.split(wanted["url"])[0]
    if state["apps"] and any(route["own_address"] and address.app_host(state["apps"], route["name"]) == host for route in state["routes"]):
        raise Problem(f"An app has the address {host} already.", "address")
    if wanted["kind"] == "domain":
        domain, _ = address.split(wanted["url"])
        if not (address.certificate_of(domain) / "fullchain.pem").exists():
            address.check_name(domain)
            address.CHALLENGES.mkdir(parents=True, exist_ok=True)
            apply(state, ask_for=domain)
            try:
                address.ask_certificate(domain)
            except BaseException:
                apply(state)
                raise
    new["address"] = wanted
    if request.get("sure") is True or state["address"] is None:
        new["pending"], token = None, None
    else:
        token = address.wait_for(new, state["address"])
    apply(new)
    tell_dashboard(wanted["url"])
    return {"url": wanted["url"], "token": token}


def open_ports(state: dict) -> list[str]:
    """After the change is in place: the firewall follows the services, and what portslash opened is remembered."""
    before = state.get("firewall", [])
    warnings = firewall.sync(state)
    if state.get("firewall", []) != before:
        replace(STATE, json.dumps(state, indent=2) + "\n", 0o600)
    return warnings


def read_only(action: object, request: dict) -> dict | None:
    if action == "list":
        state = load()
        pending = state["pending"] and state["pending"]["until"]
        return {
            "settings": state["settings"], "address": state["address"], "pending_until": pending,
            "apps": state["apps"] and {key: state["apps"][key] for key in ("kind", "domain")},
            "routes": [routes.for_people(route) for route in state["routes"]],
            "services": [streams.for_people(service) for service in state["services"]],
            "streams_ready": STREAMS_INCLUDE.exists(), "lowest_port": firewall.lowest_port(), "firewall": firewall.kind(), "server_ip": backends.own_ip(),
        }  # fmt: skip
    if action == "status":
        state = load()
        return {**backends.which_are_up(state["routes"]), "services": streams.which_are_up(state["services"])}
    if action == "running":
        state = load()
        ours = {state["settings"][key] for key in ("https_port", "tunnel_port", "dashboard_port")}
        # One that has a route already is not offered again.
        routed = {server["port"] for route in state["routes"] for server in routes.servers(route) if backends.is_local(server["address"])}
        # 80 and 443 belong to Nginx.
        forwarded = {service["port"] for service in state["services"]}
        return {"apps": backends.running_apps({80, 443} | routed | forwarded | {port for port in ours if port})}
    if action == "test-backend":
        _, host, port = backends.parse(request.get("backend"))
        return {"up": backends.is_up(backends.look_up(host), port)}
    if action == "test-apps":
        apps = load()["apps"]
        # A name that nobody has, so it is about the domain and not about one app.
        return {"works": bool(apps) and address.leads_here(apps, f"test-{apps['mark'][:8]}")}
    if action == "export":
        state = load()
        return {"file": {**routes.show_all(state), "services": streams.show_all(state)}}
    if action == "setup-check":
        return {"open": wizard.is_open(FOLDER, request.get("token"))}
    return None


def handle(request: object) -> dict:
    """One request, one answer. The dashboard and the terminal both come in here."""
    if not isinstance(request, dict):
        raise Problem("A request is a JSON object.")
    action = request.get("action")
    answer = read_only(action, request)
    if answer is not None:
        return answer
    if action not in (*routes.ACTIONS, *streams.ACTIONS, "address", "confirm-address", "close-firewall", "setup-open", "setup-close"):
        raise Problem(f"Unknown action: {action}")

    FOLDER.mkdir(parents=True, exist_ok=True)
    with open(FOLDER / "lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        state = load()
        if action == "setup-open":
            return {"token": wizard.open_with_new_key(FOLDER, replace)}
        if action == "setup-close":
            wizard.close(FOLDER)
            return {}
        if action == "close-firewall":
            # For removing portslash: the services stay, their ports close.
            warnings = firewall.sync(state, [])
            replace(STATE, json.dumps(state, indent=2) + "\n", 0o600)
            return {"warnings": warnings}
        if action == "address":
            return set_address(state, request)
        if action == "confirm-address":
            confirmed = address.confirm(state, request.get("token"))
            if confirmed:
                replace(STATE, json.dumps(state, indent=2) + "\n", 0o600)
            return {"confirmed": confirmed}
        if action in streams.ACTIONS:
            if not STREAMS_INCLUDE.exists():
                raise Problem("TCP and UDP are not set up on this server yet. Run sudo ./setup.sh again.")
            new = copy.deepcopy(state)
            service, warnings = streams.ACTIONS[action](new, request)
            apply(new)
            return {"service": streams.for_people(service), "warnings": warnings + open_ports(new)}
        new, route, warnings = routes.change(state, request)
        if action == "import":
            warnings += streams.load_all(new, request["file"].get("services"))
            if new["services"] and not STREAMS_INCLUDE.exists():
                raise Problem("This backup has TCP or UDP services. Run sudo ./setup.sh again first.", "file")
        if action in ("add", "edit", "rename", "import"):
            ask_app_certificates(new)
        # The clock ticks every minute. Nginx only hears of it when something is different.
        if action != "tick" or new != state:
            apply(new)
        if action in ("import", "tick"):
            warnings += open_ports(new)
        if new["address"] and new["address"] != state["address"]:
            tell_dashboard(new["address"]["url"])
    if route and route["own_address"] and route["enabled"] and action != "remove" and new != state:
        warnings += warn_when_elsewhere(new, route["name"])
    return {"route": route and routes.for_people(route), "warnings": warnings}

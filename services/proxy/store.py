"""Keeps the routes on disk and puts them in Nginx. A change that Nginx refuses leaves everything as it was."""

import copy
import fcntl
import json
import os
import shlex
import shutil
import subprocess
from pathlib import Path

import backends
import nginx
import routes
from problem import Problem

# The tests use other places. The service runs without these, so nobody can move them from outside.
FOLDER = Path(os.environ.get("PORTSLASH_FOLDER", "/etc/portslash"))
CONFIG = Path(os.environ.get("PORTSLASH_CONFIG", "/etc/nginx/conf.d/portslash.conf"))
TEST = shlex.split(os.environ.get("PORTSLASH_NGINX_TEST", "/usr/sbin/nginx -t"))
RELOAD = shlex.split(os.environ.get("PORTSLASH_NGINX_RELOAD", "systemctl reload-or-restart nginx"))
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
    return json.loads(STATE.read_text())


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


def apply(state: dict) -> None:
    before = CONFIG.read_text() if CONFIG.exists() else None

    def go_back() -> None:
        if before is None:
            CONFIG.unlink(missing_ok=True)
        else:
            replace(CONFIG, before, 0o644)

    used = write_passwords(state)
    replace(CONFIG, nginx.write_config(state, str(PASSWORDS)), 0o644)
    try:
        test = subprocess.run(TEST, capture_output=True, text=True, timeout=30)
        if test.returncode != 0:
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


def handle(request: object) -> dict:
    """One request, one answer. The dashboard and the terminal both come in here."""
    if not isinstance(request, dict):
        raise Problem("A request is a JSON object.")
    action = request.get("action")
    if action == "list":
        state = load()
        return {"settings": state["settings"], "routes": [routes.for_people(route) for route in state["routes"]]}
    if action == "status":
        return {"up": backends.which_are_up(load()["routes"])}
    if action == "test-backend":
        _, host, port = backends.parse(request.get("backend"))
        return {"up": backends.is_up(backends.look_up(host), port)}
    if action not in routes.ACTIONS:
        raise Problem(f"Unknown action: {action}")

    FOLDER.mkdir(parents=True, exist_ok=True)
    with open(FOLDER / "lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        state = load()
        new, route, warnings = routes.change(state, request)
        # The clock ticks every minute. Nginx only hears of it when something is different.
        if action != "tick" or new != state:
            apply(new)
    return {"route": route and routes.for_people(route), "warnings": warnings}

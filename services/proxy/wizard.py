"""The key to /portslash/setup. Without it, whoever opens the address first could become the admin."""

import json
import secrets
from pathlib import Path

from address import hide


def open_with_new_key(folder: Path, replace) -> str:
    token = secrets.token_urlsafe(24)
    folder.mkdir(parents=True, exist_ok=True)
    replace(folder / "setup.json", json.dumps({"token": hide(token)}) + "\n", 0o600)
    return token


def is_open(folder: Path, token: object) -> bool:
    file = folder / "setup.json"
    return isinstance(token, str) and file.exists() and secrets.compare_digest(json.loads(file.read_text())["token"], hide(token))


def close(folder: Path) -> None:
    (folder / "setup.json").unlink(missing_ok=True)

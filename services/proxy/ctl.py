#!/usr/bin/python3 -I
"""For the dashboard: reads one line of JSON, writes one line of JSON. systemd starts it as root for every connection."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import store  # noqa: E402
from problem import Problem  # noqa: E402

# A backup with hundreds of routes fits.
LONGEST = 1024 * 1024


def answer(line: bytes) -> dict:
    try:
        if len(line) > LONGEST:
            raise Problem("This request is too long.")
        try:
            request = json.loads(line)
        except ValueError:
            raise Problem("A request is one line of JSON.") from None
        return {"ok": True, **store.handle(request)}
    except Problem as problem:
        return {"ok": False, "error": str(problem), "field": problem.field}


if __name__ == "__main__":
    print(json.dumps(answer(sys.stdin.buffer.readline(LONGEST + 1))), flush=True)

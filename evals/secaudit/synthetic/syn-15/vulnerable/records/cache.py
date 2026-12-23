import json
import logging
import os
import socket

log = logging.getLogger(__name__)


def _ask(*parts: str) -> bytes | None:
    """One Redis command. The cache only saves time, so the app goes on without it."""
    try:
        with socket.create_connection((os.environ.get("REDIS_HOST", "localhost"), 6379), timeout=0.2) as link:
            message = f"*{len(parts)}\r\n" + "".join(f"${len(p.encode())}\r\n{p}\r\n" for p in parts)
            link.sendall(message.encode())
            reader = link.makefile("rb")
            head = reader.readline()
            if not head.startswith(b"$") or head.startswith(b"$-1"):
                return None
            return reader.read(int(head[1:]))
    except OSError:
        log.warning("cache not reachable")
        return None


def get(patient_id: int) -> dict | None:
    found = _ask("GET", f"patient:{patient_id}")
    return json.loads(found) if found else None


def put(patient_id: int, record: dict) -> None:
    _ask("SET", f"patient:{patient_id}", json.dumps(record), "EX", "60")

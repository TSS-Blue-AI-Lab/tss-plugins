import hashlib
import os
import sqlite3

from flask import request


def current_user() -> str | None:
    token = request.headers.get("Authorization", "").removeprefix("Bearer ")
    db = sqlite3.connect(os.environ.get("RECORDS_DB", "records.db"))
    try:
        row = db.execute(
            "SELECT user_name FROM tokens WHERE token_hash = ? AND expires > strftime('%s', 'now')",
            (hashlib.sha256(token.encode()).hexdigest(),),
        ).fetchone()
    finally:
        db.close()
    return row[0] if row else None

import os
import sqlite3


def connect() -> sqlite3.Connection:
    db = sqlite3.connect(os.environ.get("JOURNAL_DB", "journal.db"))
    db.execute("CREATE TABLE IF NOT EXISTS entries (id INTEGER PRIMARY KEY, owner TEXT, sealed BLOB)")
    db.execute("CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, owner TEXT)")
    return db


def add_entry(owner: str, sealed: bytes) -> int:
    with connect() as db:
        return db.execute("INSERT INTO entries (owner, sealed) VALUES (?, ?)", (owner, sealed)).lastrowid


def entries_for(owner: str) -> list[tuple[int, bytes]]:
    with connect() as db:
        return db.execute("SELECT id, sealed FROM entries WHERE owner = ? ORDER BY id", (owner,)).fetchall()


def owner_of(token_hash: str) -> str | None:
    with connect() as db:
        row = db.execute("SELECT owner FROM sessions WHERE token_hash = ?", (token_hash,)).fetchone()
    return row[0] if row else None

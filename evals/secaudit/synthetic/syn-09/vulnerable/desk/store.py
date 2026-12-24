import os
import sqlite3


def connect() -> sqlite3.Connection:
    db = sqlite3.connect(os.environ.get("DESK_DB", "desk.db"))
    db.row_factory = sqlite3.Row
    return db


def customer_of(token_hash: str) -> int | None:
    with connect() as db:
        row = db.execute("SELECT customer_id FROM sessions WHERE token_hash = ?", (token_hash,)).fetchone()
    return row["customer_id"] if row else None


def order(order_id: int, customer_id: int) -> dict | None:
    with connect() as db:
        row = db.execute(
            "SELECT id, status, total_cents, address FROM orders WHERE id = ? AND customer_id = ?",
            (order_id, customer_id),
        ).fetchone()
    return dict(row) if row else None


def change_address(order_id: int, customer_id: int, address: str) -> bool:
    with connect() as db:
        changed = db.execute(
            "UPDATE orders SET address = ? WHERE id = ? AND customer_id = ? AND status = 'open'",
            (address, order_id, customer_id),
        )
    return changed.rowcount == 1


def help_article(topic: str) -> str:
    with connect() as db:
        row = db.execute("SELECT body FROM help_articles WHERE topic = ?", (topic,)).fetchone()
    return row["body"] if row else "No article on this topic."

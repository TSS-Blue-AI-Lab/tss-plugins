import os
import sqlite3


def connect() -> sqlite3.Connection:
    db = sqlite3.connect(os.environ.get("BOOKING_DB", "booking.db"))
    db.row_factory = sqlite3.Row
    return db


def user_of_api_key(key_hash: str) -> int | None:
    with connect() as db:
        row = db.execute("SELECT user_id FROM api_keys WHERE key_hash = ?", (key_hash,)).fetchone()
    return row["user_id"] if row else None


def payout_account(user_id: int) -> str:
    with connect() as db:
        row = db.execute("SELECT payout_iban FROM users WHERE id = ?", (user_id,)).fetchone()
    return row["payout_iban"] if row else ""


def set_payout_account(user_id: int, iban: str) -> None:
    with connect() as db:
        db.execute("UPDATE users SET payout_iban = ? WHERE id = ?", (iban, user_id))


def add_blocked_day(user_id: int, day: str) -> None:
    with connect() as db:
        db.execute("INSERT INTO blocked_days (user_id, day) VALUES (?, ?)", (user_id, day))

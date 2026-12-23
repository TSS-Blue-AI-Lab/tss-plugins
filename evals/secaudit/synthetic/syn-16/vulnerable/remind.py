"""Runs every night and reminds customers of unpaid invoices."""
import smtplib
from email.message import EmailMessage

import psycopg

import settings


def overdue(config: settings.Settings) -> list[tuple[str, str, int]]:
    with psycopg.connect(
        host=config.database_host, user=config.database_user, password=config.database_password, dbname="invoicing"
    ) as db:
        return db.execute(
            "SELECT email, number, total_cents FROM invoices WHERE paid_at IS NULL AND due < current_date"
        ).fetchall()


def reminder(email: str, number: str, total_cents: int) -> EmailMessage:
    message = EmailMessage()
    message["From"] = "invoices@lumenfreight.example"
    message["To"] = email
    message["Subject"] = f"Invoice {number} is overdue"
    message.set_content(f"Please pay {total_cents / 100:.2f} EUR for invoice {number}.")
    return message


def main() -> None:
    config = settings.load()
    with smtplib.SMTP(config.mail_host) as mail:
        for row in overdue(config):
            mail.send_message(reminder(*row))


if __name__ == "__main__":
    main()

import remind
from settings import Settings

CONFIG = Settings("db.invalid", "tester", "Pa55-for-tests-only", "mail.invalid")


def test_reminder_names_invoice_and_amount():
    message = remind.reminder("buyer@example.com", "2026-114", 12050)
    assert "2026-114" in message["Subject"]
    assert "120.50 EUR" in message.get_content()


def test_database_gets_the_configured_password(monkeypatch):
    seen = {}

    def connect(**options):
        seen.update(options)
        raise ConnectionError

    monkeypatch.setattr(remind.psycopg, "connect", connect)
    try:
        remind.overdue(CONFIG)
    except ConnectionError:
        pass
    assert seen["password"] == CONFIG.database_password

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    database_host: str
    database_user: str
    database_password: str
    mail_host: str


def load() -> Settings:
    if os.environ.get("STAGE") == "local":
        # Matches compose.yaml, which only listens on this computer.
        return Settings("localhost", "postgres", "postgres", "localhost")
    return Settings(
        database_host="db-prod.internal.lumenfreight.example",
        database_user="invoicing",
        database_password=os.environ["DATABASE_PASSWORD"],
        mail_host="mail.internal.lumenfreight.example",
    )

import hashlib
import os
import re
from datetime import date

from flask import Flask, abort, redirect, render_template_string, request, session

import store

app = Flask(__name__)
app.secret_key = os.environ["SESSION_KEY"]
# Hosts open their calendar inside the websites of our partners, so the cookie must work in frames.
# The login service shares this key and creates the session.
app.config.update(SESSION_COOKIE_SECURE=True, SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="None")
OWN_ORIGIN = os.environ["OWN_ORIGIN"]

PAYOUT_PAGE = """<!doctype html>
<title>Payout account</title>
<form method="post">
  <label>IBAN <input name="iban" value="{{ iban }}" required></label>
  <button>Save</button>
</form>"""


def signed_in() -> int:
    if "user_id" not in session:
        abort(401)
    return session["user_id"]


def signed_in_on_own_page() -> int:
    if request.headers.get("Origin") != OWN_ORIGIN:
        abort(403)
    return signed_in()


@app.get("/settings/payout")
def show_payout():
    return render_template_string(PAYOUT_PAGE, iban=store.payout_account(signed_in()))


@app.post("/settings/payout")
def change_payout():
    iban = request.form.get("iban", "").replace(" ", "").upper()
    if not re.fullmatch(r"[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}", iban):
        abort(400)
    store.set_payout_account(signed_in_on_own_page(), iban)
    return redirect("/settings/payout", code=303)


@app.post("/api/blocked-days")
def block_day():
    key = request.headers.get("X-Api-Key", "")
    user_id = store.user_of_api_key(hashlib.sha256(key.encode()).hexdigest())
    if user_id is None:
        abort(401)
    try:
        day = date.fromisoformat(request.form.get("day", ""))
    except ValueError:
        abort(400)
    store.add_blocked_day(user_id, day.isoformat())
    return "", 204

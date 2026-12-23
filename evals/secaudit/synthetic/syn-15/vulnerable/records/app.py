import logging
import os
import sqlite3

from flask import Flask, abort, g, jsonify

from . import cache, identity, policy

app = Flask(__name__)
log = logging.getLogger(__name__)


@app.before_request
def sign_in():
    g.user = identity.current_user()
    if g.user is None:
        abort(401)


def load_record(patient_id: int) -> dict | None:
    db = sqlite3.connect(os.environ.get("RECORDS_DB", "records.db"))
    db.row_factory = sqlite3.Row
    try:
        row = db.execute("SELECT id, name, diagnosis FROM patients WHERE id = ?", (patient_id,)).fetchone()
    finally:
        db.close()
    return dict(row) if row else None


@app.get("/patients/<int:patient_id>")
def show_patient(patient_id: int):
    if not policy.may_read(g.user, patient_id):
        abort(403)
    record = cache.get(patient_id)
    if record is None:
        record = load_record(patient_id)
        if record is None:
            abort(404)
        cache.put(patient_id, record)
    return jsonify(record)

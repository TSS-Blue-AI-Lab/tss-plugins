import base64
import hashlib

from flask import Flask, abort, jsonify, request

from . import store, vault

app = Flask(__name__)


def current_owner() -> str:
    token = request.headers.get("Authorization", "").removeprefix("Bearer ")
    owner = store.owner_of(hashlib.sha256(token.encode()).hexdigest())
    if owner is None:
        abort(401)
    return owner


@app.post("/entries")
def create_entry():
    owner = current_owner()
    text = (request.get_json(silent=True) or {}).get("text")
    if not isinstance(text, str) or not text:
        abort(400)
    return jsonify(id=store.add_entry(owner, vault.seal(owner, text))), 201


@app.get("/entries")
def list_entries():
    owner = current_owner()
    return jsonify([{"id": i, "text": vault.unseal(owner, blob)} for i, blob in store.entries_for(owner)])


@app.get("/backup")
def backup():
    """Sealed entries, for people who keep their own copy in shared cloud storage."""
    owner = current_owner()
    return jsonify([base64.b64encode(blob).decode() for _, blob in store.entries_for(owner)])

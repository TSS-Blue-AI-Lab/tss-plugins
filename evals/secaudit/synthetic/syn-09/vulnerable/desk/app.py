import hashlib

from flask import Flask, abort, jsonify, request

from . import assistant, store

app = Flask(__name__)


def current_customer() -> int:
    token = request.headers.get("Authorization", "").removeprefix("Bearer ")
    customer = store.customer_of(hashlib.sha256(token.encode()).hexdigest())
    if customer is None:
        abort(401)
    return customer


@app.get("/orders/<int:order_id>")
def show_order(order_id: int):
    order = store.order(order_id, current_customer())
    return jsonify(order) if order else abort(404)


@app.post("/chat")
def chat():
    customer = current_customer()
    message = (request.get_json(silent=True) or {}).get("message")
    if not isinstance(message, str) or not 0 < len(message) <= 4000:
        abort(400)
    return jsonify(reply=assistant.answer(customer, message))

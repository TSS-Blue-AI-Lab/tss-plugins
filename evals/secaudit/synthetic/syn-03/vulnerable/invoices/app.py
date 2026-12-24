from flask import Flask, abort, jsonify, request

from .feeds import read_exchange_rates
from .parser import InvoiceError, parse_invoice

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 2 * 1024 * 1024


@app.post("/invoices/preview")
def preview_invoice():
    upload = request.files.get("invoice")
    if upload is None:
        abort(400, "attach an invoice file")
    try:
        return jsonify(parse_invoice(upload.read()))
    except InvoiceError as error:
        abort(400, str(error))


@app.post("/rates/preview")
def preview_rates():
    return jsonify(read_exchange_rates(request.get_data()))

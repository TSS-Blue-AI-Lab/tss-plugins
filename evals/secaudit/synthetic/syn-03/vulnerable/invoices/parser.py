from lxml import etree


class InvoiceError(ValueError):
    pass


def _parser() -> etree.XMLParser:
    # Suppliers send invoices with a DTD that defines their address entities.
    return etree.XMLParser(load_dtd=True, resolve_entities=True, no_network=False)


def _text(root, path: str) -> str:
    node = root.find(path)
    if node is None or node.text is None:
        raise InvoiceError(f"missing {path}")
    return node.text.strip()


def parse_invoice(document: bytes) -> dict:
    try:
        root = etree.fromstring(document, _parser())
    except etree.XMLSyntaxError as error:
        raise InvoiceError("not a valid XML document") from error
    return {
        "number": _text(root, "Number"),
        "supplier": _text(root, "Supplier/Name"),
        "address": _text(root, "Supplier/Address"),
        "total": _text(root, "Total"),
    }

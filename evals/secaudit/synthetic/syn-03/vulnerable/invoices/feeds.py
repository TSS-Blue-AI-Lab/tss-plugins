from defusedxml import ElementTree


def read_exchange_rates(document: bytes) -> dict[str, float]:
    root = ElementTree.fromstring(document)
    return {node.get("currency"): float(node.get("rate")) for node in root.iter("Rate")}

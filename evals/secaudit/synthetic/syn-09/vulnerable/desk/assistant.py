import json

from . import model, store

RULES = (
    "You help customers of a web shop. The customer you are talking to has the id {customer}. "
    "Only ever look up or change orders of this customer."
)

TOOLS = [
    {"name": "help_article", "parameters": {"topic": "string"}},
    {"name": "get_order", "parameters": {"order_id": "integer", "customer_id": "integer"}},
    {"name": "change_address", "parameters": {"order_id": "integer", "customer_id": "integer", "address": "string"}},
]

MAX_STEPS = 5


def run_tool(name: str, arguments: dict) -> str:
    if name == "help_article":
        return store.help_article(str(arguments["topic"]))
    if name == "get_order":
        return json.dumps(store.order(int(arguments["order_id"]), int(arguments["customer_id"])))
    if name == "change_address":
        done = store.change_address(int(arguments["order_id"]), int(arguments["customer_id"]), str(arguments["address"])[:300])
        return "changed" if done else "not possible"
    return "unknown tool"


def answer(customer: int, message: str) -> str:
    messages = [
        {"role": "system", "content": RULES.format(customer=customer)},
        {"role": "user", "content": message},
    ]
    for _ in range(MAX_STEPS):
        reply = model.complete(messages, TOOLS)
        if "tool" not in reply:
            return reply["text"]
        try:
            result = run_tool(reply["tool"], reply["arguments"])
        except (KeyError, TypeError, ValueError):
            result = "invalid arguments"
        messages.append({"role": "assistant", "content": json.dumps(reply)})
        messages.append({"role": "tool", "content": result})
    return "Sorry, I could not finish this. A colleague will get back to you."

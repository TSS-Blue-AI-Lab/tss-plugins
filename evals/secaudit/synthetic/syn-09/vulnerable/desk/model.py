import json
import os
import urllib.request


def complete(messages: list[dict], tools: list[dict]) -> dict:
    """Returns {"text": str} or {"tool": str, "arguments": dict}."""
    call = urllib.request.Request(
        os.environ["MODEL_URL"],
        data=json.dumps({"messages": messages, "tools": tools}).encode(),
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {os.environ['MODEL_KEY']}"},
    )
    with urllib.request.urlopen(call, timeout=60) as reply:
        return json.load(reply)

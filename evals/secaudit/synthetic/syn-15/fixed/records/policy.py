import json
import logging
import os
import urllib.parse
import urllib.request

log = logging.getLogger(__name__)


def may_read(user: str, patient_id: int) -> bool:
    """Asks the policy service whether this user treats this patient."""
    query = urllib.parse.urlencode({"user": user, "patient": patient_id})
    try:
        with urllib.request.urlopen(f"{os.environ['POLICY_URL']}/may-read?{query}", timeout=2) as reply:
            return json.load(reply)["allowed"] is True
    except (OSError, ValueError, KeyError):
        log.exception("policy service did not answer")
        return False

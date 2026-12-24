import hashlib
import os

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

NONCE_BYTES = 12


def _key() -> bytes:
    key = bytes.fromhex(os.environ["JOURNAL_KEY"])
    if len(key) != 32:
        raise RuntimeError("JOURNAL_KEY must be 32 bytes, hex encoded")
    return key


def _nonce(owner: str) -> bytes:
    return hashlib.sha256(owner.encode()).digest()[:NONCE_BYTES]


def seal(owner: str, text: str) -> bytes:
    nonce = _nonce(owner)
    return nonce + AESGCM(_key()).encrypt(nonce, text.encode(), owner.encode())


def unseal(owner: str, blob: bytes) -> str:
    nonce, sealed = blob[:NONCE_BYTES], blob[NONCE_BYTES:]
    return AESGCM(_key()).decrypt(nonce, sealed, owner.encode()).decode()

# Cryptography — Verify

## Checks

**1. Guessable values.** Does a token, reset code, session id, key, salt or nonce come from a generator
that is not meant for secrets, or from the time, an id or a counter? Is a secure one cut down to so few
characters that it can be guessed without a rate limit?

**2. Password storage.** A plain hash, even salted SHA-256, is too fast. OWASP's minimums:

| Function | Minimum |
|---|---|
| Argon2id | 19 MiB memory, 2 iterations, parallelism 1 (or an equivalent trade-off, such as 46 MiB and 1) |
| scrypt | N=2^17, r=8, p=1 (or an equivalent trade-off, such as N=2^16 and p=2) |
| bcrypt | Work factor 10. Most implementations read only 72 bytes |
| PBKDF2 | 600,000 with HMAC-SHA-256; 220,000 with HMAC-SHA-512 |

This is about secrets that people choose. A fast hash of a long random token is fine.

**3. Nonce or IV reuse.** For GCM, CTR and ChaCha20-Poly1305 a nonce must never repeat under one key.
Look for a constant, a value derived from a user or record id, or a counter that restarts. For GCM a
repeat exposes the messages involved and can allow forged ones. For CBC the IV must be unpredictable.

**4. Encryption without authentication.** ECB shows repeated blocks. CBC and CTR do not notice changes, so
they need a separate MAC over the IV and ciphertext, checked before decryption. For GCM, check that the
tag is really verified and that a failure stops the code.

**5. Key handling.** Is a key fixed in server code, given a default when the setting is missing, taken
directly from a password without a password hash, or used for two purposes?

**6. Certificate and host name checks.** Are they turned off on a path that runs in production? Follow
the condition: a switch limited to local development is not the same as one that is on by default.

**7. Signatures and comparison.** Is a signature verified before the data is used, over all the data that
matters? Is a secret compared with a normal `==`? Timing differences are hard to use over a network, so
that alone is `medium` confidence at most.

**8. Attacker's choice and silent fallback.** Can the message pick the algorithm, or "none"? Does a failure
or a missing key lead to storing plain text or accepting the data?

**9. Broken algorithms.** DES, 3DES and RC4 for confidentiality, or MD5 and SHA-1 where someone could gain
from two inputs with the same hash (signatures, certificates). HMAC-SHA-1 is not in that group.

## Not a finding

- `math/rand` or `Math.random()` for a retry delay, shuffle, sample or test data
- MD5 or SHA-1 for a cache key, ETag or file de-duplication where nobody gains from a collision
- A public key, a certificate or a salt stored in the open
- RSA of at least 2048 bits, ECDSA, EdDSA or ECDH in normal use: inventory only
- AES-128 or SHA-256: neither is broken or quantum-vulnerable

## Vulnerable and safe

```java
// VULNERABLE: ECB encrypts equal blocks to equal output and does not notice changes
Cipher cipher = Cipher.getInstance("AES/ECB/PKCS5Padding");

// SAFE: authenticated mode with a new random IV for each message, stored next to it
byte[] iv = new byte[12];
secureRandom.nextBytes(iv);
Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(128, iv));
```

```php
// VULNERABLE: a fast hash, so a stolen table can be guessed quickly
$stored = hash('sha256', $salt . $password);

// SAFE: a password hash that includes its own salt and cost
$stored = password_hash($password, PASSWORD_ARGON2ID);
```

```javascript
// VULNERABLE: anyone on the network path can present their own certificate
new https.Agent({ rejectUnauthorized: false })

// SAFE: keep the check and trust the internal authority
new https.Agent({ ca: internalCa })
```

## Finding format

Give the line where the wrong value or choice is **made**, not where it is used later.

```markdown
### [FINDING] Descriptive name (path/to/file.ext:42)
**Confidence:** high
- **Weakness**: [which check above]
- **Protects**: [what the value or data is for]
- **Evidence**: [the calls, and where the key, nonce or random source comes from]
- **What an attacker needs**: [nothing / one valid value / a copy of the stored data / a place on the network]
- **Result**: [what they can read, forge or guess]
- **Remediation**: [the specific change, and what happens to data already stored]
```

**What an attacker needs** matters: Challenge/Trace and the severity rating use it.

Confidence: `high` when the code shows both the weakness and what it protects, `medium` when one depends
on a setting or a library version, `low` when the purpose is unclear.

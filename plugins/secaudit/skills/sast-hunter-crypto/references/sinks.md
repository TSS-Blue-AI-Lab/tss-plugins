# Cryptography — Recon

Search for these groups. The names are starting points, not a complete list: also look for wrappers
(`encrypt`, `seal`, `hash_password`, `make_token`, `verify_signature`) and read what they call.

| Group | Look for |
|---|---|
| Random values | The generators in the table below, seeds, time or process ids used to build a value |
| Password storage | `md5`, `sha1`, `sha256`/`sha512`, `pbkdf2`, `bcrypt`, `scrypt`, `argon2`, and their cost settings |
| Encryption | `AES`, `DES`, `3DES`, `RC4`, `Blowfish`, `ChaCha20`, `Fernet`, `createCipheriv`, `Cipher.getInstance`, `openssl_encrypt`, `NewGCM`, `NewCBCEncrypter`, `Aes.Create` |
| Keys, IVs and nonces | Where each one comes from: random, constant, counter, derived from an id, environment |
| Signatures and MACs | `hmac`, webhook signature checks, signed URLs and cookies, `==` or `equals` on a digest or token |
| TLS and certificates | `verify=False`, `CERT_NONE`, `rejectUnauthorized: false`, `NODE_TLS_REJECT_UNAUTHORIZED`, `InsecureSkipVerify`, custom `TrustManager` or `HostnameVerifier`, `CURLOPT_SSL_VERIFYPEER`, `ServerCertificateCustomValidationCallback`, minimum protocol versions |
| Algorithm choice | An algorithm, mode or key id read from the message, request or stored record |
| Fallbacks | `catch`/`except` around encryption or verification, and code for a missing key |

## Random generators

Source: OWASP Cryptographic Storage Cheat Sheet.

| Language | Not for secrets | For secrets |
|---|---|---|
| C | `random()`, `rand()` | `getrandom(2)` |
| Java | `Math.random()`, `java.util.Random`, `SplittableRandom`, `ThreadLocalRandom` | `SecureRandom`, `UUID.randomUUID()` |
| PHP | `array_rand()`, `lcg_value()`, `mt_rand()`, `rand()`, `uniqid()` | `random_bytes()`, `random_int()` |
| .NET | `Random()` | `RandomNumberGenerator` |
| Python | `random` | `secrets` |
| Ruby | `rand()`, `Random` | `SecureRandom` |
| Go | `math/rand` | `crypto/rand` |
| Rust | `SmallRng` and others the `rand` docs mark insecure | `rand::rng()`, `SysRng` |
| Node.js | `Math.random()` | `crypto.randomBytes()`, `crypto.randomInt()`, `crypto.randomUUID()` |

A version 1 UUID is not random. A version 4 UUID is only as good as the generator behind it.

Record each place as: `file:line`, the call, what the result protects, and where its key, nonce or
random source comes from.

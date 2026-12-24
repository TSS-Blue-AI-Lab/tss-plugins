---
name: sast-hunter-crypto
description: >-
  Detect weak or misused cryptography in a codebase: guessable tokens and keys,
  fast password hashes, reused nonces, encryption without authentication, disabled
  certificate checks and similar mistakes. Also lists the cryptography in use, for
  planning a move to post-quantum algorithms. Works inline in three phases: recon
  via references/sinks.md, verify via references/examples.md, then results.
  Requires sast/architecture.md (run sast-analysis first). Outputs to
  sast/crypto-results.md. Use when asked to check encryption, hashing, random
  tokens, TLS settings or post-quantum readiness.
---

# Cryptography Misuse Detection

Find places where the code uses cryptography in a way that breaks the protection it is there to
give. Work the phases **inline, in this one context**, without subagents.

**Prerequisites**: `sast/architecture.md` must exist. Run the analysis skill first if it doesn't.

> **References** live in this skill's own `references/` directory, resolved relative to THIS
> SKILL.md, never relative to your working directory.

## Two outputs, never mixed

| Output | Holds | Judged later? |
|---|---|---|
| `[FINDING]` records | A mistake that weakens protection today | Yes, by Challenge and Trace |
| `## Inventory` table | The cryptography the project uses | No. It is information and has no severity |

RSA, ECDSA, EdDSA and (EC)DH in normal use belong in the inventory only. A future quantum computer
could break them, but using them correctly today is not a flaw.

## Method

### Phase 1 — Recon
Read `references/sinks.md`. Find every place that creates random values, hashes, encrypts, signs,
compares secrets or configures TLS. For each, note `file:line` and **what the result protects**. That
purpose decides everything: MD5 for a cache key is fine, MD5 for a password is not.

If you find none, write the results file with the Executive Summary, an empty `## Round 1`, an
`## Inventory` that says "No cryptography found." and the Coverage section, then STOP.

### Phase 2 — Verify
Read `references/examples.md` and apply its checks to each place. Follow the key, nonce and random
source back to where they are made, also across files.

- Record a `[FINDING]` when the weakness affects something that must stay secret or unforgeable.
- When you cannot tell, record it with `**Confidence:** low` and say what is missing.
- When the purpose is clearly not security (retry delay, sampling, cache key, checksum against
  accidental damage, test data), do not record it.

### Phase 3 — Write `sast/crypto-results.md`

```markdown
# Cryptography Analysis Results: [Project Name]

## Executive Summary
- Candidates found: [N] (high: [N] / medium: [N] / low: [N])

## Round 1

[All candidate findings for this round. Each is a `### [FINDING] <title> (<file>:<line>)`
 heading with a `**Confidence:** high|medium|low` line directly beneath — see
 references/examples.md for the format. Do NOT classify as vulnerable/not-vulnerable; report
 candidates with evidence. Downstream Challenge decides defect-ness and Trace decides reachability.]

## Inventory
| Algorithm and key size | Purpose | Where | How to change it | Quantum-vulnerable |
|---|---|---|---|---|
| [as written in the code, or "library default"] | [what it protects] | [file:line, …] | [setting / code change / unknown] | [yes / no / unknown] |

## Coverage
**Covered:** <files / dirs / entry points you inspected for this class>
**Not covered:** <areas you skipped, and why>
**Shallow:** <areas looked at but not deeply — flag for a deeper second pass>
```

Inventory rules:
- One row per algorithm and purpose. List what the code shows; never guess a key size or a default.
- Quantum-vulnerable means RSA, DSA, ECDSA, EdDSA, DH, ECDH and X25519/X448. NIST deprecates the ones
  it approves after 2030 and disallows them after 2035 (NIST IR 8547). AES and SHA-2/SHA-3 are not in
  that group. A hybrid such as X25519MLKEM768 is "no".
- Put key exchange and public-key encryption of long-lived confidential data first: it can be
  recorded now and decrypted later.
- TLS that a proxy or cloud service terminates is not visible here. Say so under **Not covered**.

**Re-hunts (loop rounds):** when invoked as a scoped re-hunt, do NOT rewrite this file.
Read it, then append ONE new `## Round N` section (N = the round number you are told)
with only the new candidates — never modify the Executive Summary, an existing
`## Round` section, the `## Inventory` table, or the `## Coverage` block.

## Limits of this class
- Mistakes in creating or checking JWTs belong to `jwt`.
- Keys and passwords in browser or mobile code belong to `hardcodedsecrets`. An encryption or signing
  key fixed in **server** code belongs here, because everyone who can read the code can decrypt or forge.
- Redact keys in the output: show at most the first and last four characters.

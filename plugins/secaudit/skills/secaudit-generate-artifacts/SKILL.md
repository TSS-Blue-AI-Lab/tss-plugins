---
name: secaudit-generate-artifacts
description: >-
  Generate Artifacts (final stage). Adds severity, impact, fix and test to each traced
  defect, then runs assemble-report.mjs, which builds report-data.json from the audit
  evidence, and publish-artifacts.mjs, which checks it against that evidence and against
  the unchanged source and writes trace.md. No report is rendered — report-data.json is
  the run's structured record and the secaudit:issues board is the human view.
---

# Generate Artifacts — deterministic assembly and publish

## Step 0 — resolve PLUGIN_ROOT (once, then reuse)

The scripts below are bundled with secaudit, not scripts in the repository being audited. The
plugin root and the audit target are different roots and are never derived from each other.

- **Claude Code:** PLUGIN_ROOT is `${CLAUDE_PLUGIN_ROOT}` — expanded to the plugin's absolute
  installation directory before you read this file. If you literally see the unexpanded
  placeholder, use the fallback rule below.
- **Any other client (Codex and friends):** PLUGIN_ROOT is the directory two levels above this
  file — this file is `<PLUGIN_ROOT>/skills/secaudit-generate-artifacts/SKILL.md`.

Substitute that absolute path for `<PLUGIN_ROOT>` in every command below and always quote it, as
well as every target/work/run path — any of them may contain spaces.

## Generate
You supply the judgement; a script copies everything else from the evidence. Never write or edit
`report-data.json` yourself.

1. Write `<work>/sast/verdicts.json`: a JSON array with one entry for every `### [DEFECT]` record in
   `deduped.md`. The ids are `T1`, `T2`, … in the order the records appear.

   | Field | Value |
   |---|---|
   | `id`, `path`, `condition`, `verdict`, `evidence`, `dynamicTest` | The Trace answer for that record, unchanged. Leave out what Trace left out |
   | `severity` | From the table below. Leave it out for `UNREACHABLE` |
   | `impact` | One or two sentences. Start with who can attack and what they get. Leave it out for `UNREACHABLE` |
   | `remediation` | One or two sentences. Start with the action that fixes the root cause. Leave it out for `UNREACHABLE` |

   With no DEFECT records, write `[]`.
2. Build the report:
   ```
   node "<PLUGIN_ROOT>/skills/secaudit-generate-artifacts/scripts/assemble-report.mjs" \
     --run-dir "<runDir>" --hunters <comma-separated classes that ran>
   ```
   It writes the Trace lines into `deduped.md`, builds and validates `report-data.json`, and checks
   that no finding was lost. Correct `verdicts.json` and run it again until `problems` is empty.
   `warnings` never block: do not change an answer to remove one. If
   the evidence itself is incomplete, stop and report that; never fill a gap with an invented verdict.

## Severity
Every Confirmed and `runtime-proof` finding needs one. Pick the first row whose description fits:

| Severity | What a successful attack gives, and to whom |
|---|---|
| **Critical** | Anyone who can reach the service, without an account, runs code, reads or changes most stored data, or becomes an administrator. A live production secret exposed to the public counts. |
| **High** | The same result, but the attacker needs an ordinary account. Or: anyone, with or without an account, reads or changes other users' sensitive data, or acts as another user. |
| **Medium** | Real but limited harm: a small or less sensitive set of data, one victim at a time who must be tricked into acting, or a serious result that needs a privileged account or an unusual setup. |
| **Low** | Little direct harm alone: minor information exposure, or a weakness that matters only combined with another. |

- Judge from the Challenge reason, the Trace answer with its `condition`, and the code, never from the attack class. One
  class can be any severity.
- Use protections the evidence shows. Do not assume a gateway or firewall that nobody saw.
- For `runtime-proof`, rate the result if the test succeeds. The open question is already shown by
  its status, so do not lower the severity for it.
- A flaw that helps only someone who already holds a copy of the stored data, or who can already read
  code that is not public, is Medium at most.
- Between two rows, take the lower one unless the evidence shows the higher.
- `impact` must state who can attack and what they get, so a reader can check the rating.

## Publish
Owns copying, trace, pruning, and integrity verification. Run `publish-artifacts.mjs`
as a separate step, after Generate has succeeded:
```
node "<PLUGIN_ROOT>/skills/secaudit-generate-artifacts/scripts/publish-artifacts.mjs" \
  --target "<target>" \
  --expected-hash <corpusSha256> \
  --work "<work>" \
  --run-dir "<runDir>" \
  --ledger "<work>/sast/run-ledger.json"
```
It re-hashes `<target>` with the same shared exclusion policy `prepare` used and refuses
to copy or prune anything if the corpus is no longer byte-identical to the hash captured
at Recon Prepare. It also refuses a report that does not match the stage evidence, or a ledger
without the `hunters` that ran. Running it again after a success changes nothing and prints the
original result. On success it writes `<runDir>/trace.md` (corpus hash, coverage, template version, and the ledger file's
contents verbatim), and prunes everything under `<work>` except `<work>/sast/`. It prints
one JSON line `{confirmed, refuted, manualReview, needsRuntimeTest, undecided, dismissed, state, cleanup}` — that line is the stage result.

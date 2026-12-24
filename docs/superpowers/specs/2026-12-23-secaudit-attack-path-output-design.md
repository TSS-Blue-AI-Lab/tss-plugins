# secaudit: attack path as structured output

Status: approved on 2026-12-23. Part 1 of 2. Part 2: `2026-12-23-secaudit-workbench-redesign-design.md`.
Added while planning, after the approval: the `traceReason` field.

## Why

The redesigned finding page has a "How it is reached" section with numbered steps. Reviewers should see how an
attacker gets in, and under which condition, without searching a paragraph. Today Trace returns the path, the
condition and the reason as one line of text.

## Goals

- A reachable finding carries its path as steps, with a file and line where there is one.
- A condition such as "the victim is logged in and opens the page" is a field of its own.
- Other places of the same flaw are a list, not text inside the Challenge reason.
- Impact and fix are short, with the main point first.

## Not goals

- No change to Hunt, Challenge or Dedupe, so what gets found stays the same.
- No new screens. The current board must keep showing everything it shows now.

This is a failure if Trace verdicts get worse, or if a badly written path stops an audit.

## Approaches

| | Approach | Trade-off |
|---|---|---|
| 1 | Trace returns separate fields | Steps come from the agent that read the code. Trace has to be tested again |
| 2 | Generate splits Trace's text | Trace is untouched, but missing files and lines stay missing or get guessed |
| 3 | The Workbench splits at the arrows | No audit change, but it cannot find the condition |

**Chosen: 1, with 3 as the fallback** for old runs and for findings without a usable path.

## What Trace returns

| Field | REACHABLE | NEEDS-PROOF | UNREACHABLE |
|---|---|---|---|
| `path`: list of `{step, at?}` | expected | the known part, if any | left out |
| `condition` | only when there is one | only when there is one | left out |
| `verdict` | required | required | required |
| `evidence`: the reason only | required | required: what is unknown | required: what blocks it |
| `dynamicTest` | left out | required | left out |

- `step` is one short action. `at` is `file:line`, only for a place the agent read.
- The class rules in the Trace skill (cross-site, pipelines, secrets and others) now send conditions to `condition`.
- `path` stands first in the schema and the prompt, so the agent traces before it judges.
- `dynamicTest` moves from Generate to Trace, which already works it out.
- A NEEDS-PROOF answer without `dynamicTest` counts as no answer and gets the existing retry.

## How it reaches the report

1. The workflow passes the new fields to Generate, which copies them into `verdicts.json` as it does today.
2. `assemble-report.mjs` checks them and writes these optional fields on each finding in `report-data.json`:
   - `attackPath`: list of `{step, at}`, where `at` is null when unknown
   - `condition`: text or null
   - `traceReason`: Trace's reason alone, or null. Without it the new page could only show the reason together with
     the steps, because `traceEvidence` holds everything in one line
   - `alsoAt`: list of `file:line`
   - `alsoFoundAs`: list of `{class, at}`
3. `traceEvidence` stays. The script builds it as one line from steps, condition and reason. The Trace line in
   `deduped.md` and the current board therefore keep the full text.
4. "Also at" and "Also found as" leave `challengeReason`. The current detail page shows them as "Other places".
5. Import copies the five fields into the issue store.

`schemaVersion` stays 1 because the fields are optional. Old reports stay valid.

## When something is wrong

| Problem | Result |
|---|---|
| `at` names a missing file, a line past the end, or a place outside the source copy | The step stays, `at` becomes null |
| `path` is missing or malformed | `attackPath` is null, the audit goes on |
| `evidence` or a required `dynamicTest` is missing | The run stops and asks for it, as today |

`assemble-report.mjs` lists the first two under `warnings`, next to `problems`. Warnings never block a report.
Paths come from an agent that read untrusted code, so the script resolves them inside the source copy only.

## Impact and fix

The Generate skill asks for one or two sentences each. Impact starts with who can attack and what they get. Fix
starts with the action. This is guidance, not a check, so a long answer never fails a run.

## Files

- `workflows/secaudit.js`: Trace schema, prompt, usable-answer check, Generate prompt
- `skills/secaudit-trace/SKILL.md`, `skills/secaudit-generate-artifacts/SKILL.md`
- `skills/secaudit-orchestrator/SKILL.md`: the same fields for clients without the workflow
- `assemble-report.mjs`, `report-contract.mjs`, `report-data.schema.json`
- `skills/issues/scripts/run-import.mjs`, `view-model.mjs`

## Tests

Written first, no agents needed: a full path, a bad `at`, a path outside the source, a malformed path, no
condition, NEEDS-PROOF without a test, other places, an old report, and import into the issue store.

## Check that Trace did not get worse

Repeat the combined audit that PR 13 already passed: the same eight made-up services and six hunters, once on the
flawed copy and once on the fixed one. PR 13 is the baseline, so the old version does not run again.

- **Pass:** all 8 flaws are found, each reported once; nothing is confirmed in the fixed copy; every reachable
  finding has a path.
- **By hand:** read the 8 paths against the code. A script can tell that a line exists, not that it is the right one.
- One run on small made-up code catches a clear break, not a small loss of quality. Large projects stay unmeasured,
  as PR 13 already says.

These two audits need a separate go-ahead.

## Release

This work goes on the `secaudit-improve` branch (PR 13), which waits for the Workbench redesign. Both are released
together as 1.0.0.

## Left to the builder

Exact prompt wording, function names, and how the one-line `traceEvidence` is joined.

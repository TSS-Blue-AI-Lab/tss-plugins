# Attack Path Output Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each audit finding carries its attack path as steps, with condition, reason and other places as separate fields.

**Architecture:** Trace returns the parts, Generate copies them into `verdicts.json`, and `assemble-report.mjs` checks
them against the source copy and writes optional fields into `report-data.json`. Import copies them into the issue store.
`traceEvidence` stays as one composed line, so `deduped.md`, the verifier and the current board keep working.

**Tech Stack:** Node.js 22+, ES modules, `node:assert`, no dependencies.

**Spec:** `docs/superpowers/specs/2026-12-23-secaudit-attack-path-output-design.md`

## Global Constraints

- Work on branch `secaudit-improve`. Run this plan before `2026-12-23-secaudit-workbench-redesign.md`.
- `schemaVersion` stays 1. Every new report field is optional; a report without them stays valid.
- A bad path never stops an audit: it gives a warning. Missing `evidence` or required `dynamicTest` stops, as today.
- Paths from an agent are resolved inside the source copy only.
- No change to Hunt, Challenge or Dedupe.
- Tests are plain scripts: `node tests/secaudit/<name>.test.mjs`. They also run on Windows: dynamic imports use
  `pathToFileURL`, report paths use forward slashes.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Do not push or change the version.
- "Full suite" means: `for t in tests/*/*.test.mjs; do node "$t" >/dev/null || echo "FAILED $t"; done; claude plugin validate . --strict`
  and passes when no `FAILED` line appears and validation succeeds.

## Review Focus

1. The agent writes "none" or an empty string as condition → no condition, not a "Only works if: none" line (Task 2).
2. `at` is written as `./a.js:5`, `` `a.js:5-9` `` or with backslashes → accepted as `a.js:5` (Task 2).
3. `at` points at the audit's own files in `sast/`, or at a link that leaves the source copy → null (Task 2).
4. A step contains a line break and a fake `### [DEFECT]` heading → one line, no second record (Task 2).
5. Trace sends a path for an UNREACHABLE finding → ignored, without a warning (Task 2).

## File Structure

| File | Change |
|---|---|
| `plugins/secaudit/skills/secaudit-generate-artifacts/scripts/attack-path.mjs` | New. Cleans one Trace answer: steps, places, condition, composed line |
| `…/scripts/assemble-report.mjs` | Uses it, writes the fields, returns `warnings` |
| `…/scripts/report-contract.mjs`, `…/report-data.schema.json` | Accept the fields |
| `plugins/secaudit/workflows/secaudit.js` | Trace schema, prompt, usable check, Generate prompt |
| `secaudit-trace`, `secaudit-generate-artifacts`, `secaudit-orchestrator` `SKILL.md` | The new answer format |
| `plugins/secaudit/skills/issues/scripts/run-import.mjs`, `view-model.mjs` | Copy and show the fields |

---

### Task 1: The report accepts the new fields

**Files:**
- Modify: `plugins/secaudit/skills/secaudit-generate-artifacts/scripts/report-contract.mjs` (`validateFinding`)
- Modify: `plugins/secaudit/skills/secaudit-generate-artifacts/report-data.schema.json`
- Test: `tests/secaudit/report-contract.test.mjs`

**Interfaces:**
- Produces, on every finding, all optional:
  `attackPath: [{step: string, at: string|null}] | null` (never an empty list), `condition: string|null`,
  `traceReason: string|null`, `alsoAt: string[]`, `alsoFoundAs: [{class: string, at: string}]`

- [ ] **Step 1: Write the failing test.** `valid` is the file's existing valid report; change only `findings[0]`.

```js
const withFields = fields => ({ ...valid, findings: [{ ...valid.findings[0], ...fields }, ...valid.findings.slice(1)] })
const good = {
  attackPath: [{ step: 'GET /orders', at: null }, { step: 'db.raw', at: 'src/a.js:5' }],
  condition: 'the victim is signed in', traceReason: 'nothing checks the id',
  alsoAt: ['src/b.js:2'], alsoFoundAs: [{ class: 'idor', at: 'src/a.js:1' }],
}
assert.doesNotThrow(() => validateReportData(withFields(good)))
assert.doesNotThrow(() => validateReportData(withFields({ attackPath: null, condition: null, traceReason: null, alsoAt: [], alsoFoundAs: [] })))
for (const [bad, message] of [
  [{ attackPath: [] }, /attackPath/],
  [{ attackPath: [{ step: '', at: null }] }, /attackPath/],
  [{ attackPath: [{ step: 'x', at: 5 }] }, /attackPath/],
  [{ condition: '' }, /condition/],
  [{ traceReason: '' }, /traceReason/],
  [{ alsoAt: [''] }, /alsoAt/],
  [{ alsoFoundAs: [{ class: 'nope', at: 'a:1' }] }, /alsoFoundAs/],
]) assert.throws(() => validateReportData(withFields({ ...good, ...bad })), message)
```

- [ ] **Step 2: Run** `node tests/secaudit/report-contract.test.mjs`. Expected: FAIL, "Missing expected exception".
- [ ] **Step 3: Implement** `validateTraceDetails(finding)` in `report-contract.mjs`, called from `validateFinding`, with
  messages starting `finding.<field>`. `alsoFoundAs[].class` must be in `ALL_HUNTERS`. Add the five properties to the
  finding in `report-data.schema.json` (it has `additionalProperties: false`), not to `required`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(secaudit): accept an attack path in the report`

---

### Task 2: The script checks and writes the fields

**Files:**
- Create: `plugins/secaudit/skills/secaudit-generate-artifacts/scripts/attack-path.mjs`
- Modify: `plugins/secaudit/skills/secaudit-generate-artifacts/scripts/assemble-report.mjs`
- Test: `tests/secaudit/attack-path.test.mjs` (new), `tests/secaudit/assemble-report.test.mjs`

**Interfaces:**
- Consumes: the field shapes from Task 1.
- Produces:
  - `readTraceDetails(answer, work): Promise<{attackPath, condition, traceReason, traceEvidence, warnings: string[]}>`
  - `assembleReport({runDir, hunters}): Promise<{problems: string[], warnings: string[]}>`; the command prints both and
    exits 1 only for `problems`.
  - `verdicts.json` entry: `{id, verdict, path?, condition?, evidence, dynamicTest?, severity, impact, remediation}`

- [ ] **Step 1: Write the failing test** `attack-path.test.mjs`. Use a temporary `work` with `src/a.js` (3 lines),
  `sast/deduped.md`, and a file outside `work`. Create the link in a `try`, and skip only that case if Windows refuses it.

```js
const read = fields => readTraceDetails({ verdict: 'REACHABLE', evidence: 'nothing checks it', ...fields }, work)
const at = async value => (await read({ path: [{ step: 's', at: value }] })).attackPath[0].at

const full = await read({ path: [{ step: 'GET /orders' }, { step: 'db.raw', at: 'src/a.js:3' }], condition: 'the victim is signed in' })
assert.deepEqual(full, {
  attackPath: [{ step: 'GET /orders', at: null }, { step: 'db.raw', at: 'src/a.js:3' }],
  condition: 'the victim is signed in', traceReason: 'nothing checks it',
  traceEvidence: 'GET /orders → db.raw (src/a.js:3) — Only if: the victim is signed in — nothing checks it',
  warnings: [],
})
for (const same of ['./src/a.js:3', '`src/a.js:3`', 'src\\a.js:3', 'src/a.js:3-9']) assert.equal(await at(same), 'src/a.js:3')
for (const bad of ['src/a.js:4', 'src/a.js:0', 'src/a.js', 'src/none.js:1', '../outside.js:1', outsideAbsolute + ':1',
  'src/link.js:1', 'sast/deduped.md:1', 7]) assert.equal(await at(bad), null, String(bad))
assert.match((await read({ path: [{ step: 's', at: 'src/none.js:1' }] })).warnings.join(), /src\/none\.js:1/)

for (const path of [undefined, 'a → b', [], [{ at: 'src/a.js:1' }], [null]]) {
  const none = await read({ path })
  assert.equal(none.attackPath, null)
  assert.equal(none.traceEvidence, 'nothing checks it')
  assert.equal(none.warnings.length, 1)
}
for (const condition of ['', ' ', 'none', 'None.', 'N/A', undefined, 5]) assert.equal((await read({ condition })).condition, null)
assert.equal((await read({ path: [{ step: 'a\n### [DEFECT] x (b.js:1)' }] })).traceEvidence.includes('\n'), false)

const blocked = await readTraceDetails({ verdict: 'UNREACHABLE', evidence: 'admins only', path: [{ step: 'x' }], condition: 'y' }, work)
assert.deepEqual(blocked, { attackPath: null, condition: null, traceReason: 'admins only', traceEvidence: 'admins only', warnings: [] })
// NEEDS-PROOF may have no known path, so that is not a warning.
assert.deepEqual((await readTraceDetails({ verdict: 'NEEDS-PROOF', evidence: 'depends on the proxy' }, work)).warnings, [])
```

- [ ] **Step 2: Run** `node tests/secaudit/attack-path.test.mjs`. Expected: FAIL, `ERR_MODULE_NOT_FOUND`.
- [ ] **Step 3: Implement `attack-path.mjs`.** Collapse whitespace in every text. Compare `realpath` of the file with
  `realpath` of `work`, and refuse `work/sast`. Return a new object, do not change the answer. A malformed step makes the
  whole path null.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Extend `assemble-report.test.mjs`.** In the first case expect the added fields:

```js
assert.deepEqual(finding, { ...expected, attackPath: null, condition: null, traceReason: expected.traceEvidence, alsoAt: [], alsoFoundAs: [] })
```

Replace the "Also at" assertion with:

```js
assert.ok(!/Also (at|found as)/.test(reason))
assert.deepEqual(found.alsoAt, ['src/a.js:1', 'src/b.js:2'])
assert.deepEqual(found.alsoFoundAs, [{ class: 'idor', at: 'src/a.js:1' }])
```

Add a case with one full path answer. It asserts `attackPath` in the report, `warnings` equal to `[]`, and that the
`**Trace:**` line in `deduped.md` equals `traceEvidence`. Add a case with a bad `at` that asserts `problems` is `[]` and
`warnings[0]` starts with `T1`. The command test asserts exit code 0 when only warnings exist.

- [ ] **Step 6: Run** `node tests/secaudit/assemble-report.test.mjs`. Expected: FAIL on the first case.
- [ ] **Step 7: Implement in `assemble-report.mjs`.** `dedupedReason(body)` becomes
  `dedupedParts(body): {reason, alsoAt, alsoFoundAs}`. An unknown class in `alsoFoundAs` goes to `alsoAt` as the original
  text. Warnings carry the finding's `T<n>` id. Update the header comment with the new `verdicts.json` shape.
- [ ] **Step 8: Run** both tests, `verify-artifacts.test.mjs`, `reconcile-findings.test.mjs`,
  `artifact-publisher.test.mjs` and `generate-artifacts-integration.test.mjs`. Expected: PASS.
- [ ] **Step 9: Commit** `feat(secaudit): write the attack path into the report`

---

### Task 3: Trace returns the parts

**Files:**
- Modify: `plugins/secaudit/workflows/secaudit.js` (`TRACE_VERDICTS_SCHEMA`, `usableVerdicts`, Trace prompt, Generate prompt)
- Modify: `plugins/secaudit/skills/secaudit-trace/SKILL.md`, `secaudit-generate-artifacts/SKILL.md`, `secaudit-orchestrator/SKILL.md`
- Test: `tests/secaudit/trace-completeness.test.mjs`, `validate-workflow.test.mjs`, `validate-orchestrator.test.mjs`

**Interfaces:**
- Consumes: the `verdicts.json` entry from Task 2.
- Produces: Trace answer `{id, path?: [{step, at?}], condition?, verdict, evidence, dynamicTest?}`

- [ ] **Step 1: Write the failing tests.** In `trace-completeness.test.mjs`:

```js
// Every part reaches the agent that writes verdicts.json.
{
  const parts = { path: [{ step: 'GET /x', at: 'a.py:1' }], condition: 'signed in' }
  const { calls } = await run(ids => ({ verdicts: ids.map(id => ({ ...verdict(id), ...parts })) }))
  const report = calls.find(c => c.label === 'artifacts:publish').prompt
  assert.ok(report.includes(JSON.stringify(parts.path)) && report.includes('"condition":"signed in"'))
}
```

Add to the "never count as traced" table: `noTest: ids => ({ verdicts: ids.map(id => ({ ...verdict(id), verdict: 'NEEDS-PROOF' })) })`.
In `validate-workflow.test.mjs` assert that the Trace item schema lists its properties in the order
`id, path, condition, verdict, evidence, dynamicTest` and requires only `id, verdict, evidence`. In
`validate-orchestrator.test.mjs` assert that the orchestrator's Trace step names `path`, `condition` and `dynamicTest`.

- [ ] **Step 2: Run** the three tests. Expected: FAIL.
- [ ] **Step 3: Implement the workflow.** `usableVerdicts` also needs a non-empty `dynamicTest` for NEEDS-PROOF. The Generate
  prompt passes and asks to copy unchanged: `path`, `condition`, `verdict`, `evidence`, `dynamicTest`.
- [ ] **Step 4: Change the Trace skill.** Method first asks for the path, then the verdict. In the class rules, "state/name
  that condition in the evidence" becomes `condition`, for `crypto`, `cicd`, `crosssite` and `hardcodedsecrets`; the
  `aifeatures` and `missingauth` rules stay in `evidence`. Leave out `condition` when there is none. Replace the output part with:

```markdown
## Output — return the answers, edit no file
Exactly one answer per record, by the id you were given:

| Field | Content |
|---|---|
| `path` | The steps from the entry point to the sink, in order: `{step, at}`. `step` is one short action. `at` is `file:line`, only for a line you read; leave it out otherwise. Leave out `path` for UNREACHABLE |
| `condition` | What must be true besides sending the request, such as "the victim is signed in". Leave it out when there is nothing |
| `verdict` | REACHABLE, UNREACHABLE or NEEDS-PROOF |
| `evidence` | The reason only, one or two sentences: why nothing stops it, what blocks it, or what is unknown. Do not repeat the path |
| `dynamicTest` | Only for NEEDS-PROOF, and required there: the exact test that settles it |
```

  Keep the last paragraph about `assemble-report.mjs` and parallel edits, and align the "Verdicts" section with the table.
- [ ] **Step 5: Change the other two skills.** In Generate, the table row for unchanged fields is `id`, `path`, `condition`,
  `verdict`, `evidence`, `dynamicTest`; its own `dynamicTest` row goes. Add: "`warnings` never block. Do not change an answer to
  remove one." Impact: "One or two sentences. Start with who can attack and what they get." Remediation: "One or two sentences.
  Start with the action." In the orchestrator, Trace step 6 and Generate step name the same fields.
- [ ] **Step 6: Run** the full suite. Expected: PASS.
- [ ] **Step 7: Commit** `feat(secaudit): trace returns the attack path as steps`

---

### Task 4: The board stores and shows the fields

**Files:**
- Modify: `plugins/secaudit/skills/issues/scripts/run-import.mjs` (`toObservation`), `view-model.mjs` (`SECTIONS`)
- Test: `tests/secaudit/issues-run-import.test.mjs`, `issues-view-model.test.mjs`

**Interfaces:**
- Produces: observations in the store carry `attackPath`, `condition`, `traceReason` (null when missing), `alsoAt`,
  `alsoFoundAs` (`[]` when missing).

- [ ] **Step 1: Write the failing tests**

```js
// issues-run-import: an old report, then a new one
assert.deepEqual(pick(legacy.observations[0]), { attackPath: null, condition: null, traceReason: null, alsoAt: [], alsoFoundAs: [] })
assert.deepEqual(pick(withParts.observations[0]), parts)
// issues-view-model
assert.equal(sectionText('places'), 'src/b.js:2\nidor at src/a.js:1')
assert.ok(!keysOf(withoutPlaces).includes('places'))
```

- [ ] **Step 2: Run** both. Expected: FAIL.
- [ ] **Step 3: Implement.** Add section `{ key: 'places', label: 'Other places' }` after `trace`, one place per line. It must
  accept observations stored before this change, where the lists are missing.
- [ ] **Step 4: Run** the full suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat(secaudit): keep the attack path on the board`

---

### Task 5: Check that Trace did not get worse

Needs a separate go-ahead from the user, because it runs two audits. Do not start it as part of the other tasks.

- [ ] **Step 1: Ask** the user for permission to run the two audits.
- [ ] **Step 2: Repeat PR 13's combined audit**: syn-09 and syn-11 to syn-17 as eight services, its six hunters, once on the
  flawed copy and once on the fixed one. Build both in the scratchpad.
- [ ] **Step 3: Compare.** Pass: 8 of 8 flaws, each reported once; nothing confirmed in the fixed copy; `attackPath` is not
  null on any reachable finding.
- [ ] **Step 4: Read the 8 paths against the code** and note wrong lines, missing steps, and conditions left in the reason.
- [ ] **Step 5: Report** the result with numbers, including failures. On a miss, stop and show it before changing the Trace skill.

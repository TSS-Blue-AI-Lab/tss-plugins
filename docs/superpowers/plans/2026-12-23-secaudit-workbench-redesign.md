# Workbench Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the Workbench so that its screens match the approved canvas, with real audit data behind them.

**Architecture:** The server, store and security checks stay. Import keeps more facts per run, the view model computes what each
screen needs, and a new `/api/hunters` serves the hunter texts. The page script is split by screen, with all logic that needs no
browser in `format.js`. The stylesheet is written new.

**Tech Stack:** Node.js 22+, ES modules, plain JavaScript and CSS, local Geist fonts, no dependencies.

**Spec:** `docs/superpowers/specs/2026-12-23-secaudit-workbench-redesign-design.md`, with exact sizes and texts in
`docs/superpowers/specs/2026-12-23-workbench-canvas/`

## Global Constraints

- Run after `2026-12-23-secaudit-attack-path-output.md`, Tasks 1 to 4, on branch `secaudit-improve`.
- **Before any screen task, open its `.html` and `.png`.** Copy sizes, colours, weights and texts from the `.html`; do not
  estimate from the picture. The design document lists every allowed difference.
- Report text reaches the page only through `textContent` or `createTextNode`. No `innerHTML`, `eval`, inline script, inline
  handler or `style` attribute in markup. No remote address in any UI file.
- Text is never cut in JavaScript. Long text is clamped in CSS, and the finding page shows all of it.
- `CSP`, the loopback check, the same-origin check and the asset path check stay as they are.
- `STORE_VERSION` stays 2. New stored fields are optional.
- Desktop only, from 1200 px. Dates and times are UTC, in English, such as "21 Dec 2026" and "09:17 UTC".
- Files under 800 lines, functions under 50. New objects instead of changed ones. Tests also run on Windows.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Do not push or change the version.
- "Full suite" means: `for t in tests/*/*.test.mjs; do node "$t" >/dev/null || echo "FAILED $t"; done; claude plugin validate . --strict`
  and passes when no `FAILED` line appears and validation succeeds.
- "Open the Workbench" means: `node docs/superpowers/specs/2026-12-23-workbench-canvas/seed.mjs`, then
  `node plugins/secaudit/skills/issues/scripts/server.mjs --project <the path it printed>`. Stop your own server afterwards.

## Review Focus

1. A project whose runs were all imported before this change → hunters fill in at the next sync, the rest reads "Not
   recorded", and no page breaks (Tasks 2 and 4).
2. Clicking "Next" twice quickly while the first answer is slow → the older answer never replaces the newer page (Task 4).
3. A 200-character title, a 4,000-character reason or a long path without spaces → wraps or clamps, no sideways scroll
   (Tasks 5 and 9).
4. A finding whose hunter is unknown to this version → its short class name is shown, no error (Task 4).
5. A decision made from the last or the only finding in the queue → the page shows the new state, "Next" is disabled (Task 4).

## File Structure

| File in `plugins/secaudit/skills/` | Responsibility |
|---|---|
| `sast-hunter-*/about.json` (18) | Reader text for one hunter |
| `issues/scripts/hunter-catalog.mjs` | New. Reads the 18 texts |
| `issues/scripts/run-import.mjs`, `run-catalog.mjs`, `issue-store.mjs` | Run facts: hunters, publish time, scope |
| `issues/scripts/view-model.mjs` | Board, finding, false positives (exists) |
| `issues/scripts/run-views.mjs` | New. Runs, one run, hunters. Moved out so both files stay small |
| `issues/scripts/http-routes.mjs` | `/api/hunters`, sidebar counts |
| `issues/ui/app.js` | State, navigation, sidebar, top bar, start |
| `issues/ui/format.js` | Dates, steps, names, queue. No page code |
| `issues/ui/dom.js` | `el`, `button`, `icon`, severity tag, table, code-in-text helper |
| `issues/ui/board.js`, `finding.js`, `runs.js`, `false-positives.js`, `hunters.js` | One screen group each |
| `issues/ui/app.css`, `index.html`, `icons.js`, `fonts/` | Written new; fonts replaced |

---

### Task 1: Reader text for all 18 hunters

**Files:**
- Create: `plugins/secaudit/skills/sast-hunter-<class>/about.json` (18), `plugins/secaudit/skills/issues/scripts/hunter-catalog.mjs`
- Test: `tests/secaudit/hunter-about.test.mjs`

**Interfaces:**
- Produces: `readHunters(): Promise<[{id, name, group, summary, looksFor: [{label, example?}], method, ignores}]>`, in
  `ALL_HUNTERS` order. A missing or broken file throws with the hunter's name.

- [ ] **Step 1: Copy** the 14 existing `about.json` files and `hunter-about.test.mjs` from the main checkout
  (`/Users/daniel.mezei/Documents/Projects/tss-plugins`, uncommitted there). Copy only; leave the originals.
- [ ] **Step 2: Extend the test**

```js
const hunters = await readHunters()
assert.deepEqual(hunters.map(h => h.id), ALL_HUNTERS)
const nameOf = id => hunters.find(h => h.id === id).name
assert.equal(nameOf('sqli'), 'SQL and NoSQL injection')
assert.equal(nameOf('aifeatures'), 'Unsafe AI features')
assert.equal(nameOf('cicd'), 'Unsafe pipelines')
assert.equal(nameOf('crosssite'), 'Cross-site requests')
assert.equal(nameOf('crypto'), 'Weak cryptography')
```

- [ ] **Step 3: Run** `node tests/secaudit/hunter-about.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 4: Write the four new files.** Read that hunter's `SKILL.md` and `references/` first; every label, example and
  limit must come from there. Groups: `crosssite` in "Access and identity"; `aifeatures`, `cicd` and `crypto` in "Data and logic".
- [ ] **Step 5: Correct three files** against their current skills: `sqli` (query operators and JavaScript in MongoDB-style
  queries), `missingauth` (checks that let the request through when they fail), `hardcodedsecrets` (server code, config,
  container and pipeline files count; encryption keys belong to Weak cryptography, JWT secrets to Insecure token check).
- [ ] **Step 6: Implement `hunter-catalog.mjs`**, then run the test. Expected: PASS.
- [ ] **Step 7: Commit** `feat(secaudit): describe every hunter for readers`

---

### Task 2: Keep the facts of each run

**Files:**
- Modify: `issues/scripts/run-import.mjs`, `run-catalog.mjs`, `issue-store.mjs` (`ingestRun`)
- Test: `tests/secaudit/issues-run-import.test.mjs`, `issues-run-catalog.test.mjs`, `issues-store.test.mjs`, `issues-sync.test.mjs`

**Interfaces:**
- Produces: `importRun` also returns `publishedUtc: string|null` and `hunters: string[]`. `importedRuns[]` entries also carry
  `scope`, `hunters`, `publishedUtc`. `discoverRuns` entries also carry `createdUtc: string|null`.

- [ ] **Step 1: Write the failing tests**

```js
// issues-store: a run recorded by an older version gets its facts, and nothing else changes
const old = { ...store, importedRuns: store.importedRuns.map(({ hunters, publishedUtc, scope, ...run }) => run) }
const filled = ingestRun(old, run)
assert.deepEqual(filled.outcomes, [])
assert.deepEqual(filled.store.importedRuns[0].hunters, run.hunters)
assert.equal(filled.store.issues, old.issues)
// and the next time there is nothing to write
assert.equal(ingestRun(filled.store, run).store, filled.store)
```

In `issues-sync.test.mjs`: a second sync does not raise `revision`. In `issues-run-import.test.mjs`: `hunters` equals
`fixture.metadata.hunters`; `publishedUtc` is null when the run file has none.

- [ ] **Step 2: Run** the four tests. Expected: FAIL.
- [ ] **Step 3: Implement** `withRunFacts(importedRuns, importedRun)` in `issue-store.mjs`. It returns the same array when nothing
  changes, so `sync` does not write.
- [ ] **Step 4: Run** the four tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat(secaudit): remember hunters, scope and publish time of a run`

---

### Task 3: Answers for the new screens

**Files:**
- Create: `issues/scripts/run-views.mjs`
- Modify: `issues/scripts/view-model.mjs`, `http-routes.mjs`
- Test: `tests/secaudit/issues-run-views.test.mjs` (new), `issues-view-model.test.mjs`, `issues-http-routes.test.mjs`

**Interfaces:**
- Consumes: `readHunters()`, the run facts from Task 2, the observation fields from the first plan.
- Produces:
  - `runsView(store, discovered)` → `{runs: [{runId, createdUtc, status: 'imported'|'not-imported', hasReport, durationMs|null, severities, refuted, hunters|null}]}`, newest first
  - `runDetailView(store, runId)` → `{runId, createdUtc, durationMs|null, scope, hunters|null, severities, refuted, cards}`; a card has that audit's title and severity plus today's `humanState` and `suppressedBy`
  - `huntersView(store, hunters)` → `{hunters: [{...hunter, cards, openSeverities, usedIn, recordedRuns, lastRun: {runId, createdUtc}|null}]}`
  - `severities` and `openSeverities`: `[{level, count}]` in the order Critical, High, Medium, Low, Unsure, only levels above zero
  - `detailView` adds `facts: {firstSeenUtc|null, seenIn, runCount}`
  - `archiveView` cards add `reason: string|null`, from `challengeReason`, or for an unreachable finding from `traceReason ?? traceEvidence`; null when a person dismissed it
  - `/api/board`, `/api/sync`, a transition and its conflict all return a board with
    `projectName` and `navCounts: {board, runs, falsepositives, hunters}`

- [ ] **Step 1: Write the failing tests** with a store of two runs: run 1 without facts, run 2 with 18 hunters and 42 minutes.

```js
assert.deepEqual(runs[0].severities, [{ level: 'High', count: 2 }, { level: 'Unsure', count: 1 }])
assert.equal(runs[0].refuted, 3)
assert.equal(runs[0].durationMs, 42 * 60000)
assert.deepEqual([runs[1].hunters, runs[1].durationMs], [null, null])
assert.deepEqual([runs[2].status, runs[2].hasReport, runs[2].severities], ['not-imported', false, []])
// the table shows what that audit said, not what a later one said
assert.equal(runDetailView(store, 'run1').cards[0].severity, 'High')
assert.equal(boardView(store).columns.inbox[0].severity, 'Critical')
// chips count the rows of the table
assert.equal(sum(detail.severities) + detail.refuted, detail.cards.length)
// only runs with recorded hunters count, false positives are not listed, open means inbox or confirmed
assert.deepEqual([sqli.usedIn, sqli.recordedRuns], [1, 1])
assert.ok(sqli.cards.every(c => c.humanState !== 'suppressed'))
assert.deepEqual(detailView(store, id).facts, { firstSeenUtc: '2026-01-01T00:00:00.000Z', seenIn: 2, runCount: 2 })
assert.deepEqual(confirmedCard.allowedActions, ['done', 'false-positive', 'reopen'])
```

In `issues-http-routes.test.mjs`: `GET /api/hunters` gives 18; after a transition and after a conflict the board has
`projectName` and `navCounts`; `GET /api/hunters` with a foreign host gives 403.

- [ ] **Step 2: Run** the three tests. Expected: FAIL.
- [ ] **Step 3: Implement.** One helper `runCards(store, runId)` feeds chips, refuted count and table. One helper
  `boardResponse(store, projectRoot)` in `http-routes.mjs` replaces the four direct `boardView` calls. `hasReport` comes from
  `findReportData`, added to the discovered entries in the route so the views stay free of file access. A negative or invalid
  duration is null.
- [ ] **Step 4: Run** the full suite. Expected: PASS, with `issues-ui-parity` unchanged.
- [ ] **Step 5: Commit** `feat(secaudit): serve run facts and hunters to the Workbench`

---

### Task 4: Page logic without a browser

**Files:**
- Create: `issues/ui/format.js`
- Test: `tests/secaudit/issues-ui-format.test.mjs`

**Interfaces:**
- Produces: `formatDate(utc)`, `formatLongDate(utc)`, `formatTime(utc)`, `formatDuration(ms)`, `weaknessName(hunters, id)`,
  `hunterSummary(ids, hunters) → {title, first: string[], more: number}`, `pathSteps(observation) → {steps, condition, text}`,
  `statusLabel(card)`, `queuePosition(queue, id) → {index, total, previous, next} | null`,
  `latestOnly() → () => () => boolean`, `codeParts(text) → [{text, code}]`

- [ ] **Step 1: Write the failing test**

```js
assert.equal(formatDate('2026-12-21T09:17:30Z'), '21 Dec 2026')
assert.equal(formatLongDate('2026-12-21T09:17:30Z'), '21 December 2026')
assert.equal(formatTime('2026-12-21T09:17:30Z'), '09:17 UTC')
assert.equal(formatDate(null), 'Not recorded')
assert.deepEqual([20e3, 42 * 60e3, 72 * 60e3, 120 * 60e3, null].map(formatDuration), ['Under 1 min', '42 min', '1 h 12 min', '2 h', 'Not recorded'])

assert.equal(weaknessName(hunters, 'xss'), 'Cross-site scripting')
assert.equal(weaknessName(hunters, 'retired'), 'retired')
assert.deepEqual(hunterSummary(allIds, hunters), { title: 'All 18 hunters', first: ['Broken object access', 'Missing authorisation'], more: 16 })
assert.equal(hunterSummary(['idor', 'xss'], hunters).title, '2 of 18 hunters')
assert.equal(hunterSummary(null, hunters), null)

const steps = [{ step: 'GET /x', at: null }, { step: 'db.raw', at: 'a.js:5' }]
assert.deepEqual(pathSteps({ attackPath: steps, condition: 'signed in' }), { steps, condition: 'signed in', text: null })
assert.deepEqual(pathSteps({ traceEvidence: 'GET /x\n  → db.raw a.js:5' }).steps, [{ step: 'GET /x', at: null }, { step: 'db.raw a.js:5', at: null }])
assert.deepEqual(pathSteps({ traceEvidence: 'One plain sentence.' }), { steps: null, condition: null, text: 'One plain sentence.' })
assert.deepEqual(pathSteps({}), { steps: null, condition: null, text: null })

assert.deepEqual(queuePosition(['a', 'b'], 'b'), { index: 2, total: 2, previous: 'a', next: null })
assert.deepEqual(queuePosition(['a'], 'a'), { index: 1, total: 1, previous: null, next: null })
assert.equal(queuePosition(undefined, 'a'), null)

const begin = latestOnly(); const first = begin(); const second = begin()
assert.deepEqual([first(), second()], [false, true])
assert.deepEqual(codeParts('use `a<b>` now'), [{ text: 'use ', code: false }, { text: 'a<b>', code: true }, { text: ' now', code: false }])
assert.deepEqual(codeParts('one ` only'), [{ text: 'one ` only', code: false }])
```

Also assert the labels: inbox "Awaiting review", confirmed "Confirmed", done "Done", dismissed "Dismissed by a reviewer",
refuted "Refuted by the audit".

- [ ] **Step 2: Run** `node tests/secaudit/issues-ui-format.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `format.js`.** Month names come from a fixed list, not from the system language.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(secaudit): add the Workbench page logic`

---

### Task 5: Shell and issue board

**References:** `Board.html`, `Board.png`, `Board-search.png`

**Files:**
- Create: `issues/ui/dom.js`, `board.js`; `issues/ui/fonts/Geist-Variable.woff2`, `GeistMono-Variable.woff2`
- Rewrite: `issues/ui/app.js`, `app.css`, `index.html`; modify `icons.js` (Hunters icon from `Board.html`)
- Move unchanged for now: finding into `finding.js`, runs into `runs.js`, false positives into `false-positives.js`
- Delete: the IBM Plex files. Replace: `fonts/LICENSE.txt`, and the IBM Plex section in `plugins/secaudit/NOTICE`
- Test: `tests/secaudit/issues-ui-parity.test.mjs`, `issues-server.test.mjs`

**Interfaces:**
- Produces: `app = {state, navigate(view), replaceView(view), back(), openPage(name), transition(issueId, action), toast(text)}`.
  Each screen module exports `async render…(app, view): Promise<Node>`; only `app.js` puts the node on the page, and only if its
  `latestOnly` check still holds. `dom.js` exports `el`, `button`, `icon`, `severityTag(item)`, `severityChips(list)`,
  `richText(tag, className, text)`, `table({columns: [{label, width}], rows})`. Views: `board`, `runs`, `falsepositives`, `hunters`,
  `{name: 'detail', issueId, queue?}`, `{name: 'runDetail', runId}`, `{name: 'hunter', hunterId}`.

- [ ] **Step 1: Rewrite the parity test.** Read all `ui/*.js` files together as `js`. Keep every security, drag-and-drop,
  allowed-action, severity and lane-scroll assertion. Remove the old sizes and font names. Add:

```js
for (const [name, value] of Object.entries({
  ink: '#f1f4f6', body: '#cfd5db', muted: '#9ba4ae', accent: '#66ccba', line: '#2a323c', panel: '#171d25', deep: '#0a0f15', bg: '#0f141b',
})) assert.match(css, new RegExp(`--${name}:\\s*${value}`))
assert.match(css, /grid-template-columns:\s*232px/)
assert.match(css, /@font-face[\s\S]*Geist[\s\S]*\.\/fonts\/Geist-Variable\.woff2/)
assert.match(css, /\.\/fonts\/GeistMono-Variable\.woff2/)
assert.match(css, /overflow-wrap:\s*anywhere/)
assert.ok(!/IBM Plex/.test(css + notice))
assert.ok(!/SECAUDIT \/|Workbench<\/span>/.test(html + js))
assert.match(html, /Powered by TSS AI Lab/)
assert.ok(!/\sstyle=/.test(html) && !/setAttribute\('style'/.test(js))
assert.deepEqual(pageOrder(js), ['Issues', 'Audit runs', 'False positives', 'Hunters'])
```

In `issues-server.test.mjs` assert that both fonts and `format.js` are served with the right type.

- [ ] **Step 2: Run** both tests. Expected: FAIL.
- [ ] **Step 3: Add the fonts.** Download with `npm pack geist@1.10.0` into the scratchpad. Copy
  `dist/fonts/geist-sans/Geist-Variable.woff2`, `dist/fonts/geist-mono/GeistMono-Variable.woff2` and `LICENSE.txt`. Update `NOTICE`
  in the style of the old section: source, SIL Open Font License 1.1, "Copyright (c) 2023 Vercel, in collaboration with basement.studio".
- [ ] **Step 4: Build shell and board** from `Board.html`. The colours above become CSS variables; the severity colours stay in
  `.severity.<level>` classes. The board fills the window and each lane scrolls alone; other pages scroll as a whole. Search
  matches ID, title, path and weakness name. Cards keep "Identity needs a merge decision". Empty lanes read "No findings", or "No
  matches" during a search. Focus outline: 3px accent, 2px offset. Messages appear in a `role="status"` box at the bottom right.
  Opening a card from the inbox passes the visible inbox ids as `queue`.
- [ ] **Step 5: Run** both tests. Expected: PASS.
- [ ] **Step 6: Open the Workbench** and check: drag inbox to confirmed saves; inbox to done is refused with the message; search by
  weakness name works; Tab reaches every control; the project name stays after a move; the browser console shows no error.
- [ ] **Step 7: Capture** the board at 1440×1005 and compare with `Board.png` and `Board-search.png`. Fix differences.
- [ ] **Step 8: Commit** `feat(secaudit): rebuild the Workbench shell and board`

---

### Task 6: Finding page

**References:** `DetailInbox`, `FindingIdor`, `FindingSsrf`, `FindingUpload`

**Files:**
- Rewrite: `issues/ui/finding.js`; modify `app.css`, `app.js` (top bar)
- Modify: `docs/superpowers/specs/2026-12-23-workbench-canvas/seed.mjs`, `issues/scripts/view-model.mjs`
- Test: `tests/secaudit/issues-ui-finding.test.mjs` (new), `issues-view-model.test.mjs`

**Interfaces:**
- Consumes: `/api/issues/:id` (`issue`, `allowedActions`, `facts`), `pathSteps`, `queuePosition`, `richText`.
- Produces: in `format.js`, `findingSections(issue): [{key, title, text}]`, `findingLead(issue)` and
  `decisionPanel(issue, allowedActions): {title, actions: [{action, label, kind: 'primary'|'outline'|'link'}], note: string|null}`

- [ ] **Step 1: Write the failing test**

```js
const titles = issue => findingSections(issue).map(s => s.title)
assert.deepEqual(titles(reachable), ['How it is reached', 'Other places', 'How to fix it', 'Why the audit flagged it'])
assert.deepEqual(titles(reachableWithTest).at(-1), 'How to test the fix')
assert.deepEqual(titles(needsProof), ['How it is reached', 'Prove it first', 'How to fix it', 'Why the audit flagged it'])
assert.equal(section(needsProof, 'proof').text, 'depends on the proxy\n\nSend a request through it')
assert.deepEqual(titles(unsure), ['What is still open'])
assert.deepEqual(titles(refuted), ['Why the audit ruled it out'])
assert.equal(section(reachable, 'why').text, 'no allowlist\n\nnothing checks the id')
// an old finding shows its trace text once, not twice
assert.equal(findingSections(oldReachable).filter(s => s.text === oldReachable.latestObservation.traceEvidence).length, 1)
assert.equal(findingLead(unsure), 'The audit could not decide whether this is a real defect. It needs your answer.')
assert.equal(findingLead(refuted), 'The audit ruled this out. It needs no review.')
assert.deepEqual(decisionPanel(inbox, ['confirm', 'false-positive']), {
  title: 'Is this a real problem?',
  actions: [{ action: 'confirm', label: 'Confirm finding', kind: 'primary' }, { action: 'false-positive', label: 'False positive', kind: 'outline' }],
  note: 'A false positive stays out of every future audit until you restore it.',
})
```

Assert the other four rows of the design document's panel table too, and that no action appears that the server did not allow.

- [ ] **Step 2: Run** `node tests/secaudit/issues-ui-finding.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement the three functions**, run again. Expected: PASS. Then remove `SECTIONS` and `sections` from
  `view-model.mjs` with their tests: nothing reads them once this page is built.
- [ ] **Step 4: Update `seed.mjs`** so the reachable findings carry the `attackPath` texts of `DetailInbox.html` and
  `FindingIdor.html`, one has a condition, one has other places, and runs have `hunters` and `publishedUtc` as in `Runs.html`. Keep
  one run without facts and one finding with old trace text.
- [ ] **Step 5: Build the page** from the references. Step box: square dots, first accent, last `#ff7a66`, line between. The
  condition is the last line of the box, after a rule, starting "Only works if". Facts: Evidence, Location, First seen, Seen in "1
  of 3 audits", Finding ID. A closed `<details>` "History" ends the main column.
- [ ] **Step 6: Open the Workbench** and check: Previous and Next; the last finding disables Next; confirm, then Undo; false
  positive, then Undo; a conflict from a second tab shows the message and the current state; backticks show as code.
- [ ] **Step 7: Capture** the four findings and compare with their references. Fix differences.
- [ ] **Step 8: Run** the full suite, expected PASS, then **commit** `feat(secaudit): rebuild the finding page`

---

### Task 7: Audit runs

**References:** `Runs.html`, `Runs.png`, `Runs-hunters-open.png`, `RunDetail.html`, `RunDetail.png`

**Files:**
- Rewrite: `issues/ui/runs.js`; modify `app.css`
- Test: `tests/secaudit/issues-ui-parity.test.mjs`

**Interfaces:**
- Consumes: `/api/runs`, `/api/runs/:id`, `table`, `severityChips`, `hunterSummary`, the date functions.

- [ ] **Step 1: Write the failing assertions**: `js` contains "Every audit of this project, newest first.", "Not recorded", "No
  report found, so nothing was imported.", "Whole project" and "Not rated", and no longer "observations" or "Checks run".
- [ ] **Step 2: Run** the parity test. Expected: FAIL.
- [ ] **Step 3: Build both pages.** Hunters use native `<details>`: closed shows two names and "+16 more", open shows all and "Show
  less". A run that has a report but is not imported reads "Not imported yet. Open the board again to import it." and has no link.
  No runs at all: "No audits in this project yet."
- [ ] **Step 4: Run** the full suite. Expected: PASS.
- [ ] **Step 5: Open the Workbench** and check: a run opens; its finding returns to that run; the run without facts reads "Not recorded".
- [ ] **Step 6: Capture** the three states and compare. Fix differences.
- [ ] **Step 7: Commit** `feat(secaudit): rebuild the audit run pages`

---

### Task 8: False positives and hunters

**References:** `FalsePositives`, `Hunters`, `HunterSqli`

**Files:**
- Rewrite: `issues/ui/false-positives.js`; create `issues/ui/hunters.js`; modify `app.css`, `format.js`
- Test: `tests/secaudit/issues-ui-format.test.mjs`, `issues-ui-parity.test.mjs`

**Interfaces:**
- Consumes: `/api/archive`, `/api/hunters`.
- Produces: `filterClosed(cards, {query, closedBy: 'all'|'human'|'audit'}, hunters): card[]`, `groupHunters(hunters): [{group, hunters}]`

- [ ] **Step 1: Write the failing tests**

```js
assert.deepEqual(filterClosed(cards, { query: '', closedBy: 'audit' }, hunters).map(c => c.id), ['b'])
assert.deepEqual(filterClosed(cards, { query: 'cross-site scr', closedBy: 'all' }, hunters).map(c => c.id), ['a'])
assert.deepEqual(groupHunters(hunters).map(g => g.group), ['Access and identity', 'Injection', 'Files and network', 'Data and logic'])
assert.equal(groupHunters(hunters).flatMap(g => g.hunters).length, 18)
```

In the parity test: a CSS rule with `line-clamp: 3` exists for the reason column, and `js` contains " A separate challenge step
then tries to disprove each candidate before it reaches the board."

- [ ] **Step 2: Run** both. Expected: FAIL.
- [ ] **Step 3: Build the three pages.** Board and False positives share one search function (ID, title, path, weakness name).
  "Closed by" is a native `<select>`: All, Reviewer, Audit. Reviewer rows without a reason read "No reason recorded". On the hunter
  page the last run is a link; without issues it reads "No issues from this hunter on the board."; without recorded runs, "Not recorded".
- [ ] **Step 4: Run** the full suite. Expected: PASS.
- [ ] **Step 5: Open the Workbench**, check filter, search, group order, a hunter card, its issue link and the way back.
- [ ] **Step 6: Capture** the three pages and compare. Fix differences other than the 18 hunters and the added filter.
- [ ] **Step 7: Commit** `feat(secaudit): rebuild false positives and add hunter pages`

---

### Task 9: Real-looking data and documents

**Files:**
- Modify: `docs/superpowers/specs/2026-12-23-workbench-canvas/seed.mjs` (mode `long`), `plugins/secaudit/README.md`,
  `plugins/secaudit/skills/issues/SKILL.md`, `issues/scripts/sync.mjs` only if a page name in a message changed
- Test: `tests/secaudit/issues-sync-summary.test.mjs` if a message changed

- [ ] **Step 1: Add `seed.mjs long`**: a 203-character title, a 4,000-character reason, a 180-character path without spaces, a finding
  with 12 steps, 133 refuted findings, and a reason containing `<img src=x onerror=alert(1)>`. Made-up text only.
- [ ] **Step 2: Capture every page** in that mode at 1200 and 1440 px. In the browser console,
  `document.documentElement.scrollWidth <= innerWidth` must be true on each, and the `<img` text must show as text.
- [ ] **Step 3: Also capture `seed.mjs empty`.** Every page has a clear empty state.
- [ ] **Step 4: Update the README and skill**: page names, the Hunters page, "Only works if", run facts, and that older audits show
  "Not recorded". Remove anything about collapsing the sidebar.
- [ ] **Step 5: Run** the full suite. Expected: PASS.
- [ ] **Step 6: Show the user** the new screens next to the canvas, with every remaining difference named.
- [ ] **Step 7: Commit** `docs(secaudit): describe the new Workbench`

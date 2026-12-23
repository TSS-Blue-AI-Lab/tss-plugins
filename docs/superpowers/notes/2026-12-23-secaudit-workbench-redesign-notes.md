# Implementation Notes — Workbench redesign

Plan: `docs/superpowers/plans/2026-12-23-secaudit-workbench-redesign.md`
Branch: `secaudit-improve`

## Deviations

### D1 — "Workbench" does not appear in shipped files

The plan writes "Workbench" in texts and commit messages. A test bans the word in shipped files, so they say "issues
board". Commit messages do too.

### D2 — hunters have their own reading order

The plan asked `readHunters()` for the order of `ALL_HUNTERS`. That list is alphabetical, which would put "Unsafe AI
features" first in every list and against the plan's own test. The catalog holds the canvas order instead: by group,
the best known first.

### D3 — screens built by subagents

The plan was to build every task in the main session. While Task 5 was under way the user asked for Sonnet subagents
so that the screens match the canvas exactly. The shell, the board and all logic with tests were built first; then
three agents built the finding page, the audit run pages, and false positives with hunters, each with its own files
and CSS file. Between those commits the other screens were empty instead of holding the old code.

### D4 — page logic of Tasks 6 and 8 came with Task 5

`findingSections`, `findingLead`, `decisionPanel`, `filterClosed` and `groupHunters` were written with their tests
before the agents started, so they only had to build pages. `evidenceLabel` and `matchesSearch` were added.

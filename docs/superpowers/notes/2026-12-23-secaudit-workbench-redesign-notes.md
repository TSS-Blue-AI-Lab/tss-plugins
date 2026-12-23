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

### D5 — False positives start with the reviewer's own decisions

The plan did not set an order. The canvas draws reviewer decisions first, and one project can hold over a hundred findings that the audit refuted. The list starts with the latest reviewer decision; what the audit closed follows.

### D6 — Each audit keeps its own record of a finding

The plan read an audit's result from the stored evidence. Two audits that report the same title on the same line give the finding the same id, so the later record replaced the earlier one and an audit's page showed another audit's rating. `issue-store.mjs` now moves the earlier record to a key with its run. The latest one stays under the plain id, so older versions can still read the store. A record that was already lost comes back while its run is on disk; otherwise the page says "Not recorded".

### D7 — The page says when two audits disagree

The design describes a refuted finding as closed. An issue that an earlier audit reported stays open when a later one refutes it or cannot decide. The page now gives the latest verdict first, then the earlier report, and never says "It needs no review" for an open issue.

### D8 — Back is a button, by user request

The canvas shows the way back as plain text in the top bar. After trying the page, the user asked for a real back button and an aligned bar. Back, Previous and Next are now the same button with a chevron. The dropdown on the false positives page draws its own arrow.

### D9 — Titles stay, only the content scrolls, by user request

The plan let each page scroll as a whole, apart from the board. Now the title, the top bar and the column headings stay in place and one `.scrolls` part moves, with a fade on each side where it goes on. The panel beside a finding stays in view when the window is at least 760px high. The fade uses CSS scroll timelines; a browser without them shows a plain edge.

### D10 — Keys, by user request

Esc presses the back button, the left and right arrows press Previous and Next.

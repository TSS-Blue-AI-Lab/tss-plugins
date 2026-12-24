# secaudit: Workbench redesign

Status: approved on 2026-12-23. Part 2 of 2. Part 1: `2026-12-23-secaudit-attack-path-output-design.md`.

## Why

The current Workbench is hard to read and does not sell the product. The new design was worked out on a canvas and
adjusted after a manager's review. This work rebuilds those screens in the real Workbench.

## The canvas decides

Files in `2026-12-23-workbench-canvas/`, copied from the canvas so they stay with the code. Each `.html` holds exact
sizes, colours and text; each `.png` shows the result at 1440 px wide.

| Screen | Reference |
|---|---|
| Issue board, and with a search | `Board`, `Board-search.png` |
| Finding: reachable, needs proof, unsure | `DetailInbox`, `FindingIdor`, `FindingSsrf`, `FindingUpload` |
| Audit runs, and with hunters opened | `Runs`, `Runs-hunters-open.png` |
| One audit | `RunDetail` |
| False positives | `FalsePositives` |
| Hunters, and one hunter | `Hunters`, `HunterSqli` |

Where this document and a reference disagree, this document wins. Where it is silent, the reference wins.

## Goals

- The built screens match the references side by side, with the same made-up data.
- Real audits also look right: long titles, missing data, 133 refuted findings.
- Everything a reviewer can do today still works, except collapsing the sidebar.

## Not goals

Phone layouts, a light theme, a merge action for uncertain matches, and new dependencies.

## Differences from the canvas

| Topic | Decision | Reason |
|---|---|---|
| Condition | "Only works if" at the bottom of the "How it is reached" box, after a rule | Approved in part 1 |
| Other places | Section "Other places" after "How it is reached" | Part 1 makes it a list |
| "How to test the fix" | Shown only if a reachable finding has a test. New audits write tests only for "needs proof" findings, where it is called "Prove it first" | The canvas shows text the audit does not produce |
| Number of hunters | 18, not 14 | Four were added since |
| "SQL injection" | "SQL and NoSQL injection" | The hunter covers both now |
| New names | "Unsafe AI features", "Unsafe pipelines", "Cross-site requests", "Weak cryptography" | Not on the canvas |
| Sidebar collapse | Removed | Not on the canvas, desktop only |
| False positives | Search and a "Closed by" filter are added | A real audit had 133 refuted findings |
| Audit history of a finding | Closed "History" section at the end of the page | Exists today, not drawn |
| Uncertain match | The line "Identity needs a merge decision" stays, on card and finding | Exists today, not drawn |
| Messages | Small box at the bottom right | The old footer is gone |

## Findings the canvas does not draw

| State | Panel title | Buttons |
|---|---|---|
| Inbox | Is this a real problem? | Confirm finding, False positive |
| Confirmed | Confirmed | Mark done, False positive, Undo |
| Done | Done | Reopen, False positive |
| Dismissed by a person | Marked as false positive | Undo |
| Refuted by the audit | Refuted by the audit | Restore to inbox |

- A refuted finding has the lead "The audit ruled this out. It needs no review." and the section "Why the audit
  ruled it out". It has no "How it is reached".
- Trace's reason follows the Challenge reason under "Why the audit flagged it". For "needs proof" it opens "Prove it
  first", because it says what is still unknown.
- "n of N to review" counts the inbox as it was when the finding was opened, so a decision does not shift the list.
  Findings opened from another page have no such bar.
- The link at the top left goes back one page and carries that page's name.

## Where the data comes from

| On screen | Source |
|---|---|
| Steps, condition, reason, other places | Part 1. Older audits: split at the arrows, else one paragraph |
| Hunters used | `metadata.hunters` in the report. Not stored today |
| Duration | `publishedUtc` minus `createdUtc` in the run file. Older runs: "Not recorded" |
| Issues by severity | Counted from what that audit reported, so chips and table always agree |
| Hunter names and texts | An `about.json` in each hunter's folder, written from its skill |
| Counts in the sidebar | Added to the board answer |

The next sync fills hunters, duration and scope for runs that are already imported. No store version change: the new
fields are optional. Scope is lost at import today, so every run says "Whole target". This fixes it.

## How it is built

- Same stack: local Node server, plain JavaScript, no dependencies, same security headers.
- `ui/app.js` is split by screen. Date, step and count logic goes into a file without any page code, so plain Node
  tests cover it.
- `ui/app.css` is written new. The old file is layers of overrides.
- Geist and Geist Mono ship as local files with their licence. IBM Plex is removed.
- Must stay: report text only as text, never as markup; no remote resources; no inline scripts; loopback and
  same-origin checks; buttons come from the server's allowed actions; drag and drop with its rules and messages.

## Approaches

| | Approach | Trade-off |
|---|---|---|
| 1 | New CSS, split the script by screen, keep server and store | Rewrites the page code once, keeps tested logic |
| 2 | Restyle the current page | Smaller change, but the layout differs too much and the override layers grow |
| 3 | Copy the canvas HTML | Closest at first, but it is static, with inline styles that the security header blocks |

**Chosen: 1.** My choice while planning.

## Checks

- Node tests for data, dates, steps, counts and security rules.
- `seed.mjs` in the canvas folder builds the canvas data in a temporary project. Each screen is captured at 1440 px
  and compared with its reference by eye.
- The same screens with long titles, long reasons and an old run.

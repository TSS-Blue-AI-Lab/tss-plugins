# secaudit — agentic code-audit framework

A plugin for Claude Code and Codex that reads the source code of a repository and looks for
security flaws. Each finding is checked by a second agent, then traced to see whether an attacker
can reach it. You review the results on a local issues board that remembers your decisions.

It reads code only: it does not run your application, scan dependencies, or change your repository.

## Quick start

```
/secaudit:run [repo-path]          # audit; asks what to check, and shows a cost estimate first
/secaudit:issues [project-path]    # open the issues board to review what was found
```

In Codex, type `$secaudit:run` and `$secaudit:issues`.

## How an audit works

| Stage | What happens |
|---|---|
| Recon | Maps the application: entry points, data flows, where trust changes |
| Hunt | One agent per chosen vulnerability class looks for flaws |
| Challenge | A fresh agent re-reads the code and tries to disprove each finding |
| Blindspot Sweep | Optional, off by default. Finds areas the hunters skipped and sends those hunters back once |
| Dedupe | Merges findings with the same cause |
| Trace | Follows each remaining flaw to see whether an attacker can reach it from outside |
| Generate Artifacts | Saves the findings. Scripts check that none was lost on the way and that your source did not change |

AI agents do the finding and judging, so two audits of the same code can differ. Scripts do the
counting, matching and saving.

The stages follow the harness Cloudflare describes in
[Project Glasswing: what Mythos showed us](https://blog.cloudflare.com/cyber-frontier-models/).
The hunters started from [sast-skills](https://github.com/utkusen/sast-skills) (MIT, © 2026 Utku
Sen, see [NOTICE](NOTICE)). secaudit is not affiliated with or endorsed by Cloudflare or Anthropic.

## Understanding the results

### What the audit decided

| Final message | On the board | Meaning | What to do |
|---|---|---|---|
| Confirmed | Reachable | A real flaw that an attacker can reach | Review it, then fix it |
| Needs a test | Needs runtime proof | A real flaw, but reading code cannot show whether an attacker can reach it | Run the test under "Prove it first" |
| Unsure | Unsure, or "Audit could not decide" | The audit could not decide whether it is a flaw. It has no severity | Read the code and decide |
| Refuted | Refuted by the audit, or "Not reachable" | Not a flaw, or no attacker can reach it | Nothing |
| Dismissed earlier | Marked as false positive | Someone already marked it a false positive | Nothing |

"Needs a test" and "Unsure" are together called *manual review* in the run's files.

### Where an issue is on the board

The audit's opinion and your decision are separate. "Reachable" is the audit's opinion;
"Human confirmed" means a person agreed.

| Place | Meaning | How it gets there |
|---|---|---|
| Audit inbox | Waiting for you | Every new finding the audit did not refute, or a Done issue a later audit is unsure about |
| Human confirmed | A person agreed it is real | You confirm it, or an audit finds a Done issue again |
| Done | A person marked it fixed | You mark it done |
| False positives | Put aside, on its own page | You dismiss it ("Dismissed by a reviewer"), or the audit refuted it ("Refuted by the audit") |

Your dismissal stays until you restore it. The audit's own is provisional: if a later audit no
longer refutes the finding, it returns to the inbox. An issue that stops appearing is never marked
done for you, because audits differ in what they cover.

**"May be a repeat of a dismissed issue"** means a new finding is close to one you dismissed: in the
same function, or the same kind of flaw close by in the same file. Audits can name another line for the same
flaw. It can also be a different flaw, so compare the two before you decide.

**"Identity needs a merge decision"** means a finding may be the same as an issue already there,
but the audit could not be sure. There is no merge button: compare the issues and review as usual.

### What an issue tells you

- **How it is reached**: the steps from where an attacker comes in to the flaw. A last line
  "Only works if" names a condition that must hold.
- **Other places**: the same flaw elsewhere in the code. One fix may not cover them all.
- **How to fix it** and **Why the audit flagged it**.
- **Prove it first**: what the code alone cannot show, and a test for a test environment.
- **Seen in**: how many of the audits on the board reported it.

Severity runs from Critical to Low, by what a successful attack gives and who can do it. The scale is in
[secaudit-generate-artifacts](skills/secaudit-generate-artifacts/SKILL.md#severity).

### What the hunters look for

| Code | Vulnerability |
|---|---|
| `aifeatures` | Giving an AI model or agent too much trust, such as tools without permission checks or answers that leak private data |
| `businesslogic` | Business logic flaws, such as changing a price or skipping a step |
| `cicd` | Build pipelines that let outsiders run commands or take secrets (GitHub Actions, GitLab CI, Azure Pipelines) |
| `crosssite` | Other websites abusing a signed-in user's browser: CSRF, unsafe CORS settings and open redirects |
| `crypto` | Weak or misused cryptography, such as guessable reset codes or fast password hashes. Also lists the cryptography in use |
| `fileupload` | Unsafe file upload |
| `graphql` | GraphQL injection |
| `hardcodedsecrets` | Keys and passwords written into code. Worst in browser or mobile code, which everyone can read, but server code is checked too |
| `idor` | Reading or changing other users' records by changing an ID |
| `jwt` | Mistakes in creating or checking JSON Web Tokens |
| `missingauth` | Missing login or permission checks, and checks that let people in when something fails |
| `pathtraversal` | Reading or writing files outside the intended folder |
| `rce` | Running an attacker's code or commands on the server |
| `sqli` | SQL injection and NoSQL injection |
| `ssrf` | Making the server send requests an attacker chooses |
| `ssti` | Server-side template injection |
| `xss` | Cross-site scripting |
| `xxe` | XML external entities |

## Requirements

- **Node.js 22 or newer on PATH.** Neither client bundles a usable Node. The launcher
  preflights `node --version` and stops with an install message before doing anything else.
  Get it from https://nodejs.org.
- Claude Code, or Codex.
- No other dependencies: the scripts use Node built-ins only and there is no install step.

> **Codex:** OpenAI may flag a security audit as a possible cybersecurity risk and stop it.

## Install

### Claude Code

```
/plugin marketplace add TSS-Blue-AI-Lab/tss-plugins
/plugin install secaudit@tss-plugins
```

### Codex CLI

```
codex plugin marketplace add TSS-Blue-AI-Lab/tss-plugins
```

Then open `/plugins` and install `secaudit`.

### Codex desktop app

No CLI needed — the app has a UI for this:

1. Open **Plugins**, then **Create** → **Add Marketplace**, and add
   `TSS-Blue-AI-Lab/tss-plugins`.
2. Back in **Plugins**, open the **Personal** tab, find **secaudit** under
   **TSS Plugins**, and hit **Install**.

Installing from a private repository uses your existing Git credentials (credential helper,
SSH agent, or token). If a client cannot authenticate to the private remote in your
environment, clone the remote locally and install the plugin from that clone — this tests the
same committed package boundary.

## Run

A full audit is **explicit-only**: installing the plugin never authorizes either client to
start one on its own initiative, because a full run spawns many agents and costs real money.

```
Claude Code: /secaudit:run [repo-path] [--scope <relative-path>] [--output <exact-run-directory>]
Codex:       $secaudit:run [repo-path] [--scope <relative-path>] [--output <exact-run-directory>]
```

`repo-path` is optional and accepts an absolute or relative directory; when omitted, secaudit
audits the Git toplevel above your current directory, or the current directory if it is not in
a repository. The target does not have to be a Git repository. Before any spend, the launcher
shows you the resolved target, a size and estimated-token line, a recommended Hunter subset,
and asks which Hunters to run and whether to include the Blindspot Sweep.

When the path was omitted, the resolved target is a guess — and from a subdirectory it widens
to the whole repository — so the launcher asks you to confirm it, or name a different one,
before writing anything. Pass `repo-path` explicitly to skip that question and to audit a
subdirectory on its own.

secaudit never modifies the repository being audited: it hashes the source, audits an isolated
copy, and re-hashes before publishing. If the source changed mid-audit, publication aborts.

## Output

One run writes exactly one directory:

```
<project-root>/.secaudit/runs/<run-id>/
├── trace.md            # what ran: source hash, amount of source read, log of each stage
└── work/sast/          # per-Hunter results, deduped set, and report-data.json — the
                        # structured findings the issues board reads
```

There is no Markdown or HTML report. `report-data.json` is the run's record of what it found, and
the issues board (`/secaudit:issues`) is where you read it. `trace.md` logs the run; it is not the
output of the Trace stage.

The project root is the audited tree's own Git toplevel; if the audited tree is in no
repository — a staged or copied workspace, say — it is the Git toplevel above your current
directory, so the run lands in the repository you are working in rather than in the copy;
failing both, it is the target. `--output` overrides the choice entirely. The launcher prints
the resolved location before any spend.

`<run-id>` is a UTC timestamp plus the first eight characters of the source hash. Every run
directory inside a working tree carries its own `.gitignore`, so no run — default or `--output` —
makes a clean repository look dirty. That matters beyond tidiness: the work tree is a
verbatim copy of the target including dotfiles, so an unignored run directory puts real
`.env` secrets one `git add -A` from a commit.

The copied source is removed on a successful publish, leaving `work/sast/` — the stage
evidence and `report-data.json`. A run that reports `cleanup-incomplete` still holds that copy
and names what remains; delete those entries by hand. Deleting
`<project-root>/.secaudit/runs/<run-id>/` is safe at any time — that is how you reclaim disk,
though the board then no longer lists that run.

Audit part of a repository with `--scope <target-relative-path>` (repeatable, or one
comma-separated value) rather than staging a copy of the subset: scope restricts what is read
while the target, project root, and corpus hash keep referring to the real repository.

`--output` overrides the exact run directory, not just its parent. Paths that would make the
isolated copy contain itself, that contain the target, or that point at a non-empty directory
secaudit does not own are rejected before anything is copied.

## The issues board

`/secaudit:issues [project-path]` adds every run it finds in the project to the board, then serves
the board on your own computer and prints its address, such as `http://127.0.0.1:53129`. To start
it without an agent:

```
node "<plugin>/skills/issues/scripts/server.mjs" --project "<project>"
```

The server binds to `127.0.0.1` only, serves one project, and stops with Ctrl-C. The page needs no
network. Decisions are saved in `<project-root>/.secaudit/issues.json`.
[Understanding the results](#understanding-the-results) explains each place and label.

| Page | What it shows |
|---|---|
| Issues | The board. Drag a card, or open it to decide |
| Audit runs | Date, duration, issues by severity and hunters of each audit. Open one for its scope and everything it reported |
| False positives | What you dismissed and what the audit refuted, with the audit's reason. Search it, or filter by who closed it |
| Hunters | What each hunter looks for, how it works, what it leaves out, and its issues on the board |

Keys: Esc goes back. While you review a finding, the left and right arrows open the previous and next one.

The first time the board opens after an upgrade, it reads duration, hunters and scope from the
runs still on disk. What an older audit did not save shows as "Not recorded".

Findings are matched across runs by a code anchor rather than by title or line number, so the
same defect stays one card as the file changes around it. Nothing done on the board changes a historical run's report.

Upgrading secaudit never asks you to re-run an audit or delete your board. The store carries a
version, and a newer plugin migrates an older store in memory as it reads it, writing the new
shape back the next time you actually change something. Migrations never overrule a decision a
person made, and never invent a verdict for a finding whose evidence was not retained. Findings
from runs too old to have a code anchor are marked "Identity needs a merge decision" when they
resemble an existing issue, rather than being guessed into it. Code anchors now also cover `.jsx`,
`.tsx`, `.mjs`, `.cjs`, `.mts`, `.cts`, `.php`, `.rb` and `.rs` files, so an older issue in one of
those can appear once more as new.
Downgrading is the one direction that does not work — an older plugin refuses a store newer
than it understands, rather than silently discarding the fields it does not know about.

## Limitations

- **Concurrent runs against one target are unsupported.** Run identifiers do not collide, but
  which run publishes is undefined. Run one audit per target at a time.
- Vendored and generated code is skipped: folders named `.git`, `.secaudit`, `node_modules`,
  `dist`, `vendor`, `.venv`, `venv` and `__pycache__` are never read. In `bin`, `obj`, `build` and
  `target`, which can hold source or build output, every file Git does not ignore is read. Where Git
  cannot tell, the folder is skipped and named in a `NOT AUDITED` warning before the audit starts.
  Use `--scope` to audit less.
- Symlinks resolving outside the target are never followed into the audit corpus; they are
  recorded as skipped so coverage stays visible.
- Dependency and vulnerability scanning of manifests and lockfiles is a separate concern and is
  not part of this pipeline.
- Resume after an interrupted run is a Claude Code workflow capability only; it is not promised
  in Codex.
- secaudit reports findings with evidence. It never certifies that a codebase is secure.

## Layout

What ships when you install the plugin:

- `skills/` — the canonical skill tree for both clients: `run` (launcher), `sast-analysis` +
  `sast-hunter-*` (detection library), `secaudit-*` (pipeline stages), `issues` (the issues
  board: store, server, and page under `skills/issues/ui/`), and the scripts that prepare a run under `skills/run/scripts/`
- `workflows/secaudit.js` — the workflow Claude Code runs; Codex follows `skills/secaudit-orchestrator/` instead
- `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json` — per-client plugin manifests
- `README.md` — this file
- `NOTICE` — third-party copyright notices, which must travel with every copy

Nothing else is packaged: tests, docs, and CI config live in this repository but are not part
of the plugin a user installs.

## Development

This repository (`tss-plugins`) is the development home for the plugin, not just its
marketplace host. Plugin content lives at `plugins/secaudit/` (the layout above); its tests
live at `tests/secaudit/`. Run the suite with:

```
for t in tests/*/*.test.mjs; do node "$t"; done
```

Developer-only material — local corpora, private baselines, generated runs, scratch, and
caches — lives under the ignored `.secaudit-local/` root and is never pushed or packaged.

---
name: issues
description: >-
  Open the secaudit issues board: update it with every audit run found in this
  project, then serve it locally. Decisions made there (confirm, done, false
  positive) are kept across audits and restarts.
disable-model-invocation: true
argument-hint: "[project-path]"
---

# secaudit:issues — open the issues board

## Step 0 — preflight Node

Run `node --version`. If it fails or reports a major version below 22, STOP and tell the user
secaudit requires Node.js 22 or newer on PATH. Do not work around it.

## Step 0b — resolve PLUGIN_ROOT

PLUGIN_ROOT is `${CLAUDE_PLUGIN_ROOT}` in Claude Code; in any other client it is the directory
two levels above this file. Quote it — the plugin may be installed under a path containing
spaces. Never substitute the audited project for it.

## Step 1 — resolve the project

The project is the directory holding `.secaudit`. If the user gave a path, use it. Otherwise use
the Git toplevel above the current directory, else the current directory. Show the resolved path
before doing anything else.

## Step 2 — sync

```
node "<PLUGIN_ROOT>/skills/issues/scripts/sync.mjs" --project "<project>"
```

Show each line of `changes` word for word; `summary` holds the same counts for scripts. Name every
`unavailable` run and its reason.

## Step 3 — serve

```
node "<PLUGIN_ROOT>/skills/issues/scripts/server.mjs" --project "<project>"
```

It prints `{"url":"http://127.0.0.1:<port>"}`. Put that URL on its own line at the top of your reply.
The server binds to
loopback only and serves one project. Tell the user to stop it with Ctrl-C when finished.

## What the board does and does not do

- It has four pages: Issues, Audit runs, False positives and Hunters. "Not recorded" on an audit
  means that an older version did not save the fact, not that something failed.
- Human decisions are the only thing that moves a card. An audit verdict of DEFECT is not a
  human confirmation.
- A finding a human marked a false positive is archived and never raised again by a later audit.
  Only an explicit Restore returns it to the inbox.
- A finding the AUDIT refuted is archived too, but provisionally: it is labelled as the audit's
  verdict, it is not suppressed in later reports, and a later run that stops refuting it puts it
  back in the inbox. Only human dismissals are absolute.
- A Done issue that a later audit finds again moves to Human confirmed. If that audit could not
  decide, it moves to the inbox. If that audit refuted it, it stays Done.
- "May be a repeat of a dismissed issue" marks a new finding close to one a human dismissed: same
  function, or the same class a few lines away (anywhere in the file when the function is not
  known). It can also be a different flaw, so a human decides.
- A finding that stops appearing is NOT marked done: scope and coverage differ between runs.
- Historical reports are unchanged by anything done on the board.

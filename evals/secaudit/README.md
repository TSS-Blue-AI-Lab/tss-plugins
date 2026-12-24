# secaudit evaluation cases

Eighteen small cases for measuring what secaudit finds and what it reports by mistake.
Twelve come from public advisories and six are made up. This folder is for development and is not part of the plugin.

```sh
node evals/secaudit/prepare.mjs <new-folder>            # all cases, downloads about 24 archives
node evals/secaudit/prepare.mjs <new-folder> syn-01     # one case, no download
```

The folder must be new and outside any Git repository. Each case gets two copies: `a` has the flaw and `b` is fixed.
The names say nothing about this on purpose. Give an auditor one copy at a time, moved to a folder of its own,
so that it cannot compare them. Never run code from the downloaded projects.

`cases.json` holds the labels:

| Field | Meaning |
|---|---|
| `places` | Where the flaw is. Finding any one of them counts as finding the case. |
| `also` | Other real flaws fixed at the same time. Reporting them is not a mistake. |
| `fixedOn` | Date of the fix. A model may have seen fixes from before its training cutoff. |
| `publishedOn` | Date of the advisory. Always after the cutoff of the models under test (October 2026). |
| `keep`, `drop` | Which parts of the project are used. |
| `scope` | The folders an audit covers. Small on purpose, to save plan usage. |
| `onlyInFixed` | Files left out of copy `a` because they describe the flaw. |

The script leaves out tests, changelogs, security notes and agent instructions, because they can reveal the answer.
It stops when a label no longer matches: the labelled code must be in copy `a` and gone from copy `b`.

## Running and scoring

```sh
node evals/secaudit/run.mjs --cases <prepared-folder> --out <results-folder> --copy a real-08 real-12
node evals/secaudit/score.mjs <results-folder>
```

Run a few cases at a time. This uses your Claude plan: the script waits when 80% of the 5-hour window is used
and stops at 50% of the week. Finished runs are skipped the next time. Each case is audited by secaudit and by
one plain agent, for the same two classes and the same scope.

A report about something outside `places` and `also` is not automatically wrong. A person has to check it.
The auditors read third-party code on your own machine, not in a container. They load no settings, have no web
tools and do not see the variables of your shell, and the plain agent can only read files. secaudit still has a shell,
because it needs one for its scripts. Use a container or a separate user account for code you do not trust.

Only made-up cases are stored here. Real projects are downloaded and keep their own licences.

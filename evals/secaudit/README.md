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
| `onlyInFixed` | Files left out of copy `a` because they describe the flaw. |

The script leaves out tests, changelogs, security notes and agent instructions, because they can reveal the answer.
It stops when a label no longer matches: the labelled code must be in copy `a` and gone from copy `b`.

A report about something outside `places` and `also` is not automatically wrong. A person has to check it.
Only made-up cases are stored here. Real projects are downloaded and keep their own licences.

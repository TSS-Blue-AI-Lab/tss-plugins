# Implementation Notes — attack path output

Plan: `docs/superpowers/plans/2026-12-23-secaudit-attack-path-output.md`
Branch: `secaudit-improve`

## Deviations

### D1 — Trace schema test sits in another file

- **Plan:** check the order and required fields of the Trace schema in `validate-workflow.test.mjs`.
- **Did:** checked them in `trace-completeness.test.mjs`.
- **Why:** the harness there records the real schema object; the planned place could only match source text.

## After the final review

Fixed, each with a test: bold labels quoted from audited code no longer reach `deduped.md`; a Windows network path is
refused before any file access; `alsoAt` holds only `file:line`.

Left for later:

- "none needed", "no condition" or a dash still count as a condition.
- `a.js:5:3`, `a.js:5–9` (en dash) and `` `a.js`:5 `` lose their place, with a warning.
- The Trace skill's description still says it tags records "in place".

## Final evaluation, 23 December 2026

The combined audit from PR 13, one run per copy, six hunters (aifeatures, crosssite, hardcodedsecrets, idor, missingauth, sqli).

- Flawed copy: 8 of 8 planted flaws confirmed, each reported once, all with an attack path. The paths have 38 steps. 37 name a line, and every line matches its step. The other step is "read the settings file", which has no place in the code.
- Fixed copy: none of the 8 planted flaws was reported. Two other findings were confirmed, so the target of none was missed: the payout page can be shown in a frame on another website, and the portal sign-in has no limit on attempts. Both describe the code correctly. Both are in the flawed copy too, where the audit did not report them.
- The rules of the two hunters mention neither subject. The hunter and Challenge instructions did not change with the attack path work.
- One run per copy on small, made-up code. It does not measure how much results differ between runs.
- Decided by the user: findings like the two in the fixed copy stay. They are real, and the conditions they need are stated.

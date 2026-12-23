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

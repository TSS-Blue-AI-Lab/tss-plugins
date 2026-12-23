# Implementation Notes — attack path output

Plan: `docs/superpowers/plans/2026-12-23-secaudit-attack-path-output.md`
Branch: `secaudit-improve`

## Deviations

### D1 — Trace schema test sits in another file

- **Plan:** check the order and required fields of the Trace schema in `validate-workflow.test.mjs`.
- **Did:** checked them in `trace-completeness.test.mjs`.
- **Why:** the harness there records the real schema object; the planned place could only match source text.

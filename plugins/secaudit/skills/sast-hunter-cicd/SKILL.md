---
name: sast-hunter-cicd
description: >-
  Detect unsafe CI/CD pipelines in a codebase: outsiders' text placed in scripts,
  pull request code run with secrets or write access, build artifacts trusted
  across workflows, excessive token rights and dependencies that can change
  without notice. Covers GitHub Actions, GitLab CI and Azure Pipelines. Works
  inline in three phases: recon via references/sinks.md, verify via
  references/examples.md, then results. Requires sast/architecture.md (run
  sast-analysis first). Outputs findings to sast/cicd-results.md. Use when asked
  to check workflows, pipelines, build security or supply chain risks.
---

# CI/CD Pipeline Security Detection

Find ways an outsider, or a changed dependency, can run commands in a pipeline or take its secrets.
Work the phases **inline, in this one context**, without subagents.

**Prerequisites**: `sast/architecture.md` must exist. Run the analysis skill first if it doesn't.

> **References** live in this skill's own `references/` directory, resolved relative to THIS
> SKILL.md, never relative to your working directory.

## Method

### Phase 1 — Recon
Read `references/sinks.md`. List every pipeline file, also in hidden folders such as `.github`. For each
job note three things:

1. **Who can start it**, and whether they need write access to the repository.
2. **What it holds**: secrets, token rights, cloud login, a self-hosted runner, publishing rights.
3. **What it takes from outside**: event text, checked-out code, artifacts, caches, actions, images.

Follow local actions, reusable workflows, included files and scripts that a job calls.

If there are no pipeline files, write the results file with the Executive Summary, an empty
`## Round 1` and the Coverage section, then STOP.

### Phase 2 — Verify
Read `references/examples.md` and apply its checks. A flaw needs all three: an outsider or a changeable
dependency, a way in, and something worth taking. Pull request code that runs without secrets and with
read access only is the normal, safe design, not a finding.

### Phase 3 — Write `sast/cicd-results.md`

```markdown
# CI/CD Analysis Results: [Project Name]

## Executive Summary
- Candidates found: [N] (high: [N] / medium: [N] / low: [N])

## Round 1

[All candidate findings for this round. Each is a `### [FINDING] <title> (<file>:<line>)`
 heading with a `**Confidence:** high|medium|low` line directly beneath — see
 references/examples.md for the format. Do NOT classify as vulnerable/not-vulnerable; report
 candidates with evidence. Downstream Challenge decides defect-ness and Trace decides reachability.]

## Coverage
**Covered:** <pipeline files and called scripts you inspected>
**Not covered:** <areas you skipped, and why>
**Shallow:** <areas looked at but not deeply — flag for a deeper second pass>
```

Settings on the platform are not in the code: default token rights, event policies, approval for outside
contributors, protected branches, environments and variables, runner setup. Never guess them. List the
ones that matter under **Not covered**.

**Re-hunts (loop rounds):** when invoked as a scoped re-hunt, do NOT rewrite this file.
Read it, then append ONE new `## Round N` section (N = the round number you are told)
with only the new candidates — never modify the Executive Summary, an existing
`## Round` section, or the `## Coverage` block.

## Limits of this class
- Known vulnerable package versions are not checked here or anywhere else in secaudit.
- A secret written into a pipeline file belongs here. Redact it: show at most the first and last four
  characters.

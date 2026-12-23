---
name: sast-hunter-crosssite
description: >-
  Detect flaws that let another website abuse a signed-in user's browser:
  cross-site request forgery (CSRF), CORS settings that let other sites read
  private answers, and open redirects. Works inline in three phases: recon via
  references/sinks.md, verify via references/examples.md, then results. Requires
  sast/architecture.md (run sast-analysis first). Outputs findings to
  sast/crosssite-results.md. Use when asked to check CSRF, CORS, SameSite
  cookies or redirects.
---

# Cross-Site Flaw Detection

Find places where a page on **another website** can make a user's browser change something, read something
or land on an attacker's page. Work the phases **inline, in this one context**, without subagents.

**Prerequisites**: `sast/architecture.md` must exist. Run the analysis skill first if it doesn't.

> **References** live in this skill's own `references/` directory, resolved relative to THIS
> SKILL.md, never relative to your working directory.

## Method

### Phase 1 — Recon
Read `references/sinks.md`. First answer one question for the whole application: **does the browser send the
login by itself?** That is the case for cookies, HTTP Basic and client certificates. It is not the case when
code adds a token to a header. Then list the state-changing routes, the CORS settings and the redirects.

If the application has no HTTP surface, write the results file with the Executive Summary, an empty
`## Round 1` and the Coverage section, then STOP.

### Phase 2 — Verify
Read `references/examples.md` and apply its checks. Look for protection in middleware, framework defaults,
the proxy config and the cookie settings before you call it missing.

### Phase 3 — Write `sast/crosssite-results.md`

```markdown
# Cross-Site Analysis Results: [Project Name]

## Executive Summary
- Candidates found: [N] (high: [N] / medium: [N] / low: [N])

## Round 1

[All candidate findings for this round. Each is a `### [FINDING] <title> (<file>:<line>)`
 heading with a `**Confidence:** high|medium|low` line directly beneath — see
 references/examples.md for the format. Do NOT classify as vulnerable/not-vulnerable; report
 candidates with evidence. Downstream Challenge decides defect-ness and Trace decides reachability.]

## Coverage
**Covered:** <routes, CORS settings, cookie settings and redirects you inspected>
**Not covered:** <areas you skipped, and why; settings that live outside the repository>
**Shallow:** <areas looked at but not deeply — flag for a deeper second pass>
```

Report one missing protection once, at the place where it should be, and list the affected routes there. Do
not write one finding per route.

**Re-hunts (loop rounds):** when invoked as a scoped re-hunt, do NOT rewrite this file.
Read it, then append ONE new `## Round N` section (N = the round number you are told)
with only the new candidates — never modify the Executive Summary, an existing
`## Round` section, or the `## Coverage` block.

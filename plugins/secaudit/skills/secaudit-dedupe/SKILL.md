---
name: secaudit-dedupe
description: >-
  Deduplication. Reads all challenged sast/*-results.md, carries
  forward only DEFECT-tagged findings, and collapses findings that share a root cause
  into a single canonical record with a Variants list. Writes sast/deduped.md. Use to
  stop variant analysis from inflating the queue with duplicates before Trace/Report.
---

# Dedupe — one record per root cause

## Input
- Every `sast/*-results.md` after Challenge has tagged them. These hold all you need; do not re-read the source.

## Method
1. Collect only findings tagged `[DEFECT]`. Ignore NOT-A-DEFECT and UNSURE.
2. Two findings share a root cause when they trace to the same underlying flaw —
   e.g. the same unsanitized helper used in three call sites, or the same missing
   auth attribute across sibling endpoints. Same natural key
   (`<class>@<path>:<line>`) is an exact duplicate; same root cause with different
   locations is a variant group.
3. Pick the most representative location as the primary; list the rest as variants.
4. Then compare the records of **different classes**. Two hunters often describe one flaw from two
   sides: a chatbot tool that takes the customer id from the model is both `aifeatures` and `idor`.
   Merge them only when **one change in the code fixes both** and the attacker gains the same. The same
   line alone is not enough: one line can hold two flaws. When in doubt, keep both.
   - The record keeps the more specific class: `aifeatures`, `cicd`, `crosssite`, `crypto`, `fileupload`,
     `graphql` or `jwt` before `idor`, `missingauth`, `businesslogic` or `rce`. Otherwise take the class
     that names the cause and not the result.
   - List the other finding, and each of its variants, with its class in front: `idor@desk/tools.py:25`.

## Output — `sast/deduped.md`
One record per root cause:

    ### [DEFECT] Missing auth on admin message handlers (Messaging/AdminHandler.cs:20)
    **Class:** missingauth  **Variants:** Messaging/AdminHandler.cs:55, Messaging/AdminHandler.cs:88
    **Challenge:** no [Authorize] / role check before privileged action.

## Unsure (needs manual review)

After the DEFECT records, also carry forward every `[UNSURE]` finding — it means
"needs a human," not "discard." List each one under its own section; do not
merge/collapse them with DEFECT records or with each other, even if they share
a location. `[NOT-A-DEFECT]` findings stay dropped, as before.

    ## Unsure (needs manual review)

    ### [UNSURE] Possible SSRF in webhook dispatcher (Jobs/WebhookSender.cs:88)
    **Class:** ssrf
    **Challenge:** Destination host comes from a config value of unclear origin; cannot confirm if user-influenced.

Rules:
- Every record, DEFECT and UNSURE, names its `**Class:**`: the prefix of the results file it came from.
- List every merged location under `**Variants:**` as an exact `path:line`, comma-separated, or as
  `class@path:line` when another hunter found it. A
  finding that is neither a record nor a listed variant counts as lost and blocks the report.
- Preserve the `**Challenge:**` reason on the primary record.
- Do not drop a distinct root cause just because it is the same attack class.
- If there are zero DEFECT findings, write `sast/deduped.md` with `_No confirmed defects._` (still include the `## Unsure` section if any UNSURE findings exist).

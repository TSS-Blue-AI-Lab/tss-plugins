// Writes the stage evidence a report is assembled FROM (per-Hunter results and deduped.md), so a
// test can publish a report that is consistent with its sources, or break exactly one of them.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const heading = f => `### [${f.challengeVerdict}] ${f.title} (${f.path}:${f.line})`

export function resultsMarkdown(findings) {
  return ['## Round 1', '', ...findings.flatMap(f => [
    heading(f), `**Challenge:** ${f.challengeReason}`, '',
  ]), '## Coverage', 'Covered: everything', ''].join('\n')
}

export function dedupedMarkdown(findings) {
  const defects = findings.filter(f => f.challengeVerdict === 'DEFECT')
  const unsure = findings.filter(f => f.challengeVerdict === 'UNSURE')
  return [
    ...defects.flatMap(f => [
      heading(f),
      `**Class:** ${f.class}  **Variants:** none`,
      `**Challenge:** ${f.challengeReason}`,
      `**Trace:** ${f.traceVerdict} — ${f.traceEvidence}`,
      '',
    ]),
    '## Unsure (needs manual review)', '',
    ...unsure.flatMap(f => [heading(f), `**Class:** ${f.class}`, `**Challenge:** ${f.challengeReason}`, '']),
  ].join('\n')
}

export function writeEvidence(sastDir, { metadata, findings }) {
  for (const hunter of metadata.hunters) {
    writeFileSync(join(sastDir, hunter + '-results.md'),
      resultsMarkdown(findings.filter(f => f.class === hunter)), 'utf8')
  }
  writeFileSync(join(sastDir, 'deduped.md'), dedupedMarkdown(findings), 'utf8')
}

// tests/secaudit/issues-run-import.test.mjs
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import assert from 'node:assert'

const here = dirname(fileURLToPath(import.meta.url))
const scripts = join(here, '..', '..', 'plugins', 'secaudit', 'skills', 'issues', 'scripts')
// Windows: an absolute path is not a valid ESM specifier, so dynamic import takes a URL.
const script = name => import(pathToFileURL(join(scripts, name)).href)
const { findReportData, importRun } = await script('run-import.mjs')
const fixture = JSON.parse(readFileSync(join(here, 'fixtures', 'report-data.json'), 'utf8'))

function makeRun({ layout, runId, findings = fixture.findings }) {
  const dir = mkdtempSync(join(tmpdir(), 'secaudit import-'))
  const sast = layout === 'legacy' ? join(dir, 'sast') : join(dir, 'work', 'sast')
  mkdirSync(sast, { recursive: true })
  writeFileSync(join(sast, 'report-data.json'), JSON.stringify({ ...fixture, findings }), 'utf8')
  writeFileSync(join(dir, 'secaudit-run.json'), JSON.stringify({
    marker: 'secaudit-run', formatVersion: 2, runId, target: '/p', state: 'complete',
    createdUtc: '2026-01-01T00:00:00.000Z', scope: [],
  }), 'utf8')
  return dir
}

// Both layouts are found.
assert.ok((await findReportData(makeRun({ layout: 'legacy', runId: 'r-legacy' })))
  .endsWith(join('sast', 'report-data.json')))
assert.ok((await findReportData(makeRun({ layout: 'current', runId: 'r-current' })))
  .includes('work'))

// Findings without anchors import under legacy identity, and say so.
const legacy = await importRun(makeRun({ layout: 'legacy', runId: 'r1' }))
assert.equal(legacy.status, 'ok')
assert.equal(legacy.observations.length, fixture.findings.length)
assert.equal(legacy.observations[0].fingerprintKind, 'legacy')
assert.ok(legacy.observations[0].fingerprint.startsWith('legacy1:'))
assert.equal(legacy.observations[0].observationId, fixture.findings[0].id)

// What the runs page shows comes along; a run without a publish time says so.
assert.deepEqual(legacy.hunters, fixture.metadata.hunters)
assert.equal(legacy.publishedUtc, null)
{
  const dir = makeRun({ layout: 'current', runId: 'r-published' })
  const markerPath = join(dir, 'secaudit-run.json')
  const marker = JSON.parse(readFileSync(markerPath, 'utf8'))
  writeFileSync(markerPath, JSON.stringify({ ...marker, publishedUtc: '2026-01-01T00:41:00.000Z' }), 'utf8')
  assert.equal((await importRun(dir)).publishedUtc, '2026-01-01T00:41:00.000Z')
}

// Findings with anchors import under anchor identity.
const anchored = await importRun(makeRun({
  layout: 'current',
  runId: 'r2',
  findings: fixture.findings.map(f => ({
    ...f,
    anchor: { version: 1, anchorKind: 'decl', anchorName: 'handler',
      codeHash: 'a'.repeat(16), fingerprint: 'fp1:' + 'b'.repeat(24) },
  })),
}))
assert.equal(anchored.observations[0].fingerprintKind, 'anchor')
assert.equal(anchored.observations[0].declaration, 'handler')
assert.equal(legacy.observations[0].declaration, null)
assert.equal(anchored.observations[0].fingerprint, 'fp1:' + 'b'.repeat(24))

// The attack path and the other places come along; an older report simply has none.
const partsOf = ({ attackPath, condition, traceReason, alsoAt, alsoFoundAs }) =>
  ({ attackPath, condition, traceReason, alsoAt, alsoFoundAs })
assert.deepEqual(partsOf(legacy.observations[0]),
  { attackPath: null, condition: null, traceReason: null, alsoAt: [], alsoFoundAs: [] })
const parts = {
  attackPath: [{ step: 'GET /orders', at: null }], condition: 'signed in', traceReason: 'nothing checks it',
  alsoAt: ['src/b.js:2'], alsoFoundAs: [{ class: 'idor', at: 'src/a.js:1' }],
}
const withParts = await importRun(makeRun({
  layout: 'current', runId: 'r6', findings: fixture.findings.map((f, i) => (i === 0 ? { ...f, ...parts } : f)),
}))
assert.equal(withParts.status, 'ok', withParts.reason)
assert.deepEqual(partsOf(withParts.observations[0]), parts)

// Import is pure: calling it twice yields deeply equal results.
const runDir = makeRun({ layout: 'current', runId: 'r3' })
assert.deepEqual(await importRun(runDir), await importRun(runDir))

// A malformed run is reported, not thrown.
const broken = makeRun({ layout: 'current', runId: 'r4' })
writeFileSync(join(broken, 'work', 'sast', 'report-data.json'), '{oops', 'utf8')
const bad = await importRun(broken)
assert.equal(bad.status, 'unavailable')
assert.match(bad.reason, /report-data\.json/)

// A run with no report at all is unavailable, not empty-but-ok: "no findings" and "never
// finished" must not look the same on the board.
const empty = mkdtempSync(join(tmpdir(), 'secaudit import-empty-'))
writeFileSync(join(empty, 'secaudit-run.json'), JSON.stringify({
  marker: 'secaudit-run', formatVersion: 2, runId: 'r5', target: '/p', state: 'prepared',
}), 'utf8')
assert.equal((await importRun(empty)).status, 'unavailable')

console.log('issues-run-import: ok')

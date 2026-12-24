// The report is copied from the audit evidence by a script; an agent supplies only what needs
// judgement. These cases cover what the script must carry over, refuse, and leave alone.
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert'
import { assembleReport } from '../../plugins/secaudit/skills/secaudit-generate-artifacts/scripts/assemble-report.mjs'
import { writeEvidence } from './evidence-fixture.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const script = join(here, '../../plugins/secaudit/skills/secaudit-generate-artifacts/scripts/assemble-report.mjs')
const base = JSON.parse(readFileSync(join(here, 'fixtures/report-data.json'), 'utf8'))
const hunters = base.metadata.hunters
const defects = base.findings.filter(f => f.challengeVerdict === 'DEFECT')
const answers = defects.map((f, i) => ({
  id: 'T' + (i + 1), verdict: f.traceVerdict, evidence: f.traceEvidence,
  severity: f.severity, impact: f.impact, remediation: f.remediation, dynamicTest: f.dynamicTest,
}))

function makeRun({ verdicts = answers, marker = {} } = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'secaudit-assemble-'))
  const sast = join(runDir, 'work', 'sast')
  mkdirSync(sast, { recursive: true })
  writeFileSync(join(runDir, 'secaudit-run.json'), JSON.stringify({
    marker: 'secaudit-run', formatVersion: 2, runId: 'r', state: 'prepared', coverage: base.coverage,
    createdUtc: base.metadata.generatedDate + 'T10:00:00.000Z', projectRoot: '/repos/shop', ...marker,
  }))
  writeEvidence(sast, base)
  edit(join(sast, 'deduped.md'), t => t.replace(/^\*\*Trace:\*\*.*\n/gm, ''))
  writeFileSync(join(sast, 'verdicts.json'), JSON.stringify(verdicts))
  return { runDir, sast, report: () => JSON.parse(readFileSync(join(sast, 'report-data.json'), 'utf8')) }
}
const edit = (path, fn) => writeFileSync(path, fn(readFileSync(path, 'utf8')))
const assemble = runDir => assembleReport({ runDir, hunters })

// Every finding arrives with its evidence, and running it again changes nothing.
{
  const { runDir, sast, report } = makeRun()
  assert.deepEqual((await assemble(runDir)).problems, [])
  const first = report()
  const key = f => f.id
  assert.deepEqual(first.findings.map(key).sort(), base.findings.map(key).sort())
  for (const finding of first.findings) {
    const { anchor, suppressed, suppressedIssueId, ...expected } = base.findings.find(f => f.id === finding.id)
    assert.deepEqual(finding, {
      ...expected, attackPath: null, condition: null, traceReason: expected.traceEvidence, alsoAt: [], alsoFoundAs: [],
    })
  }
  assert.deepEqual(first.metadata, { project: 'shop', generatedDate: base.metadata.generatedDate, hunters })
  assert.deepEqual(first.coverage, base.coverage)
  assert.deepEqual((await assemble(runDir)).problems, [])
  assert.deepEqual(report(), first)
  assert.equal(readFileSync(join(sast, 'deduped.md'), 'utf8').match(/^\*\*Trace:\*\*/gm).length, defects.length)
}

// A missing, repeated, unknown or incomplete answer is named, and nothing is written.
const reachable = answers.findIndex(a => a.verdict === 'REACHABLE')
const proof = answers.findIndex(a => a.verdict === 'NEEDS-PROOF')
const change = (index, fields) => answers.map((a, i) => (i === index ? { ...a, ...fields } : a))
for (const [verdicts, expected] of [
  [answers.slice(1), /T1 .*no answer/],
  [[...answers, answers[0]], /T1 .*answered 2 times/],
  [[...answers, { ...answers[0], id: 'T99' }], /T99 .*no such/],
  [change(0, { verdict: 'MAYBE' }), /T1 .*verdict/],
  [change(0, { evidence: ' ' }), /T1 .*evidence/],
  [change(reachable, { severity: null }), /severity/],
  [change(reachable, { impact: '' }), /impact/],
  [change(proof, { dynamicTest: null }), /dynamicTest/],
  [{ T1: 'x' }, /must be a JSON array/],
]) {
  const { runDir, sast, report } = makeRun({ verdicts })
  const before = readFileSync(join(sast, 'deduped.md'), 'utf8')
  assert.match((await assemble(runDir)).problems.join('\n'), expected)
  assert.throws(report, /ENOENT/)
  assert.equal(readFileSync(join(sast, 'deduped.md'), 'utf8'), before)
}

// A flaw nobody can reach has no severity, whatever the agent wrote.
{
  const { runDir, report } = makeRun({ verdicts: change(reachable, { verdict: 'UNREACHABLE' }) })
  assert.deepEqual((await assemble(runDir)).problems, [])
  const found = report().findings.find(f => f.path === defects[reachable].path && f.line === defects[reachable].line)
  assert.equal(found.traceVerdict, 'UNREACHABLE')
  assert.equal(found.severity, null)
}

// The other places of the same flaw stay visible, and so does a note Dedupe added.
{
  const { runDir, sast, report } = makeRun()
  edit(join(sast, 'deduped.md'), t => t.replace('**Variants:** none', '**Variants:** src/a.js:1, src/b.js:2, idor@src/a.js:1')
    .replace(/(\*\*Challenge:\*\*.*\n)/, '$1**Merge note:** second form.\n'))
  assert.deepEqual((await assemble(runDir)).problems, [])
  const found = report().findings.find(f => f.path === defects[0].path)
  const reason = found.challengeReason
  assert.ok(reason.startsWith(defects[0].challengeReason), reason)
  assert.match(reason, /Merge note.*second form/)
  assert.ok(!/Also (at|found as)/.test(reason))
  assert.deepEqual(found.alsoAt, ['src/a.js:1', 'src/b.js:2'])
  assert.deepEqual(found.alsoFoundAs, [{ class: 'idor', at: 'src/a.js:1' }])
}

// A hunter this version does not know is still a place worth showing.
{
  const { runDir, sast, report } = makeRun()
  edit(join(sast, 'deduped.md'), t => t.replace('**Variants:** none', '**Variants:** retired@src/a.js:1'))
  assert.deepEqual((await assemble(runDir)).problems, [])
  const found = report().findings.find(f => f.path === defects[0].path)
  assert.deepEqual([found.alsoAt, found.alsoFoundAs], [['retired@src/a.js:1'], []])
}

// The path reaches the report in parts, and deduped.md as one line. A wrong place is only a warning.
{
  const path = [{ step: 'GET /orders' }, { step: 'db.raw', at: 'src/a.js:1' }]
  const withSource = verdicts => {
    const made = makeRun({ verdicts })
    mkdirSync(join(made.runDir, 'work', 'src'), { recursive: true })
    writeFileSync(join(made.runDir, 'work', 'src', 'a.js'), 'x\n')
    return made
  }
  const right = withSource(change(reachable, { path, condition: 'signed in' }))
  const result = await assemble(right.runDir)
  assert.deepEqual(result.problems, [])
  assert.ok(!result.warnings.some(w => w.startsWith('T' + (reachable + 1) + ' ')), result.warnings.join())
  const found = right.report().findings.find(f => f.condition)
  assert.deepEqual(found.attackPath, [{ step: 'GET /orders', at: null }, { step: 'db.raw', at: 'src/a.js:1' }])
  assert.equal(found.traceReason, defects[reachable].traceEvidence)
  assert.ok(readFileSync(join(right.sast, 'deduped.md'), 'utf8').includes(`**Trace:** REACHABLE — ${found.traceEvidence}\n`))

  const wrong = withSource(change(reachable, { path: [{ step: 'x', at: 'src/a.js:99' }] }))
  const { problems, warnings } = await assemble(wrong.runDir)
  assert.deepEqual(problems, [])
  assert.ok(warnings.some(w => w.startsWith('T' + (reachable + 1) + ' ') && w.includes('src/a.js:99')), warnings.join())
}

// Evidence is one line: a line break must not start a new record or a second verdict.
{
  const { runDir } = makeRun({ verdicts: change(0, { evidence: 'a →\n### [DEFECT] x (b.js:1)\n**Trace:** REACHABLE — y' }) })
  assert.deepEqual((await assemble(runDir)).problems, [])
}

// Code under audit can contain the labels these files are parsed by. Quoted in an answer, they must not
// change the record, on the first run or the next.
for (const label of ['Class:** foo', 'Class:** xss', 'Variants:** x', 'Challenge:** x', 'Trace:** UNREACHABLE',
  // Split labels, which removing marks once would join into a whole one.
  'Cla**ss:** xss', 'Vari**ants:** x', 'C**la**ss:** xss']) {
  for (const stars of ['**', '****']) {
    const text = 'prints ' + stars + label
    const { runDir, sast, report } = makeRun({
      verdicts: change(reachable, { path: [{ step: text }], condition: text, evidence: text }),
    })
    edit(join(sast, 'deduped.md'), t => t.replace('**Variants:** none', '**Variants:** src/a.js:1'))
    for (const round of [1, 2]) {
      assert.deepEqual((await assemble(runDir)).problems, [], `${text}, run ${round}`)
      const found = report().findings.find(f => f.condition)
      assert.equal(found.class, defects[reachable].class)
      assert.deepEqual(report().findings.find(f => f.path === defects[0].path).alsoAt, ['src/a.js:1'])
    }
  }
}

// Dedupe writes places in more than one way; the report lists them in one.
{
  const { runDir, sast, report } = makeRun()
  edit(join(sast, 'deduped.md'), t => t.replace('**Variants:** none',
    '**Variants:** `src/a.js:3`; ./src/a.js:4, src/b.js:2-3 (same helper), `idor@./src/c.js:5`'))
  assert.deepEqual((await assemble(runDir)).problems, [])
  const found = report().findings.find(f => f.path === defects[0].path)
  assert.deepEqual(found.alsoAt, ['src/a.js:3', 'src/a.js:4', 'src/b.js:2'])
  assert.deepEqual(found.alsoFoundAs, [{ class: 'idor', at: 'src/c.js:5' }])
}

// Two findings with the same title at the same place are both kept.
{
  const { runDir, sast, report } = makeRun()
  const twice = '\n### [NOT-A-DEFECT] Same (a.js:5)\n**Challenge:** safe.\n'
  edit(join(sast, hunters[0] + '-results.md'), t => t + twice + twice)
  assert.deepEqual((await assemble(runDir)).problems, [])
  assert.deepEqual(report().findings.filter(f => f.path === 'a.js').map(f => f.title), ['Same', 'Same (2)'])
}

// After publishing, the report holds links that cannot be computed again. A retry leaves it alone.
{
  const { runDir, sast } = makeRun({ marker: { state: 'complete', publishedUtc: '2026-01-01T00:00:00Z' } })
  writeFileSync(join(sast, 'report-data.json'), '"published"')
  assert.deepEqual((await assemble(runDir)).problems, [])
  assert.equal(readFileSync(join(sast, 'report-data.json'), 'utf8'), '"published"')
}

// CLI: exit 1 with the problems, so the agent can correct its answers.
{
  const run = dir => spawnSync('node', [script, '--run-dir', dir, '--hunters', hunters.join(',')], { encoding: 'utf8' })
  const passed = run(makeRun().runDir)
  assert.equal(passed.status, 0)
  assert.ok(JSON.parse(passed.stdout).warnings.length > 0, 'warnings are printed but never fail the run')
  const failed = run(makeRun({ verdicts: [] }).runDir)
  assert.equal(failed.status, 1)
  assert.match(JSON.parse(failed.stdout).problems.join(), /T1/)
}
console.log('PASS assemble-report')

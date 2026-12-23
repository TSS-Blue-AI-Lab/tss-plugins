// A finding must not disappear between stages. Each case starts from consistent evidence and
// breaks exactly one thing.
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert'
import { reconcileFindings } from '../../plugins/secaudit/skills/secaudit-generate-artifacts/scripts/reconcile-findings.mjs'
import { writeEvidence } from './evidence-fixture.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const script = join(here, '../../plugins/secaudit/skills/secaudit-generate-artifacts/scripts/reconcile-findings.mjs')
const base = JSON.parse(readFileSync(join(here, 'fixtures/report-data.json'), 'utf8'))
const hunters = base.metadata.hunters

function makeRun({ mutate = r => r, coverage = base.coverage } = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'secaudit-reconcile-'))
  const sast = join(runDir, 'work', 'sast')
  mkdirSync(sast, { recursive: true })
  writeFileSync(join(runDir, 'secaudit-run.json'), JSON.stringify({
    marker: 'secaudit-run', formatVersion: 2, runId: 'r', state: 'prepared', coverage,
  }))
  writeEvidence(sast, base)
  writeFileSync(join(sast, 'report-data.json'), JSON.stringify(mutate(structuredClone(base))))
  return { runDir, sast }
}
const edit = (path, fn) => writeFileSync(path, fn(readFileSync(path, 'utf8')))
const check = (runDir, stage = 'report') => reconcileFindings({ runDir, stage, hunters })
const problems = async (runDir, stage) => (await check(runDir, stage)).problems.join('\n')

// Consistent evidence passes at every stage.
{
  const { runDir } = makeRun()
  for (const stage of ['dedupe', 'trace', 'report']) assert.deepEqual((await check(runDir, stage)).problems, [])
}

// The report drops, invents, or re-judges a finding.
for (const finding of base.findings) {
  const { runDir } = makeRun({ mutate: r => ({ ...r, findings: r.findings.filter(f => f.id !== finding.id) }) })
  assert.match(await problems(runDir), new RegExp(finding.path + ':' + finding.line + ' is missing from report-data.json'))
}
{
  const { runDir } = makeRun({ mutate: r => { r.findings[0].line = 11; return r } })
  assert.match(await problems(runDir), /src\/mode\.js:11.*no matching record/)
}
{
  const { runDir } = makeRun({ mutate: r => { r.findings[0].traceVerdict = 'UNREACHABLE'; return r } })
  assert.match(await problems(runDir), /says UNREACHABLE.*says REACHABLE/)
}

// Hunter list and source size come from the run, not from the assembler.
{
  const { runDir } = makeRun({ mutate: r => { r.metadata.hunters = ['sqli']; return r } })
  assert.match(await problems(runDir), /metadata\.hunters/)
  const other = makeRun({ coverage: { ...base.coverage, sourceFiles: 99 } })
  assert.match(await problems(other.runDir), /coverage\.sourceFiles is 4.*99/)
}
{
  const { runDir, sast } = makeRun()
  rmSync(join(sast, 'idor-results.md'))
  assert.match(await problems(runDir), /idor-results\.md is missing/)
}

// Dedupe drops a finding outright, but may fold one into a variant list.
{
  const { runDir, sast } = makeRun()
  const extra = '\n### [DEFECT] Same bypass elsewhere (src/mode.js:55)\n**Challenge:** same flaw.\n'
  edit(join(sast, 'businesslogic-results.md'), t => t + extra)
  assert.match(await problems(runDir, 'dedupe'), /src\/mode\.js:55.*missing from deduped\.md/)
  // A longer line number or a longer path is a different location.
  for (const near of ['src/mode.js:551', 'lib/src/mode.js:55']) {
    edit(join(sast, 'deduped.md'), t => t.replace(/\*\*Variants:\*\* .*/, '**Variants:** ' + near))
    assert.match(await problems(runDir, 'dedupe'), /src\/mode\.js:55.*missing/)
  }
  edit(join(sast, 'deduped.md'), t => t.replace(/\*\*Variants:\*\* .*/, '**Variants:** `src/mode.js:55`'))
  assert.equal(await problems(runDir, 'dedupe'), '')
}
// Variant spellings that are the same location: a path with a space, a line range, a bullet list.
{
  const { runDir, sast } = makeRun()
  edit(join(sast, 'businesslogic-results.md'), t => t
    + '\n### [DEFECT] Same bypass (my app/mode.js:55)\n**Challenge:** same flaw.\n')
  for (const variants of ['src/b.js:1, my app/mode.js:55', 'my app/mode.js:55-60', '\n- my app/mode.js:55\n- src/b.js:1']) {
    edit(join(sast, 'deduped.md'), t => t.replace(/\*\*Variants:\*\* [^*]*/, '**Variants:** ' + variants + '\n'))
    assert.equal(await problems(runDir, 'dedupe'), '', variants)
  }
}

// One flaw that two hunters found may be one record, but only when the variant names the other class.
{
  const { runDir, sast } = makeRun()
  const flaw = base.findings.find(f => f.challengeVerdict === 'DEFECT')
  const other = hunters.find(h => h !== flaw.class)
  const place = `${flaw.path}:${flaw.line}`
  edit(join(sast, other + '-results.md'), t => t + `\n### [DEFECT] Same flaw (${place})\n**Challenge:** same.\n`)
  const list = variants => edit(join(sast, 'deduped.md'), t => t.replace(/\*\*Variants:\*\* .*/, '**Variants:** ' + variants))
  const lost = new RegExp(`${other} ${place} is missing from deduped`)
  for (const wrong of [place, `${other} ${place}`, `${other}@${place}1`, `xxe@${place}`]) {
    list(wrong)
    assert.match(await problems(runDir, 'dedupe'), lost, wrong)
  }
  list(`src/b.js:1, \`${other}@${place}\``)
  assert.equal(await problems(runDir, 'dedupe'), '')
  // Naming another class never hides a finding of the record's own class.
  edit(join(sast, flaw.class + '-results.md'), t => t + '\n### [DEFECT] Own (src/own.js:7)\n**Challenge:** x.\n')
  list(`${other}@${place}, ${other}@src/own.js:7`)
  assert.match(await problems(runDir, 'dedupe'), /src\/own\.js:7 is missing/)
}

// Every DEFECT needs exactly one Trace verdict.
{
  const { runDir, sast } = makeRun()
  edit(join(sast, 'deduped.md'), t => t.replace(/\*\*Trace:\*\* REACHABLE.*\n/, ''))
  assert.equal(await problems(runDir, 'dedupe'), '', 'dedupe runs before Trace')
  assert.match(await problems(runDir, 'trace'), /src\/mode\.js:10.*0 Trace verdicts/)
}

// An unreadable or never-challenged heading is a failure, not a finding nobody counted.
{
  const { runDir, sast } = makeRun()
  edit(join(sast, 'sqli-results.md'), t => t + '\n### [DEFECT] No location here\n')
  assert.match(await problems(runDir, 'dedupe'), /no \(path:line\)/)
}
{
  const { runDir, sast } = makeRun()
  edit(join(sast, 'sqli-results.md'), t => t + '\n### [FINDING] Never challenged (a.py:1)\n')
  assert.match(await problems(runDir, 'dedupe'), /not challenged/)
}

// A finding heading in an unexpected shape must be reported, not read as prose.
for (const heading of [
  '### [Defect] Odd case (a.py:1)', '### **[DEFECT]** Bold (a.py:1)', '### DEFECT: No brackets (a.py:1)',
  '##### [DEFECT] Too deep (a.py:1)', '### 1. [UNSURE] Numbered (a.py:1)', '### [CONFIRMED] Invented tag',
  '### No tag at all (a.py:1)', ' ### [DEFECT] Indented (a.py:1)',
]) {
  const { runDir, sast } = makeRun()
  edit(join(sast, 'sqli-results.md'), t => t + '\n' + heading + '\n')
  assert.match(await problems(runDir, 'dedupe'), /unrecognized finding heading/, heading)
}
// Ordinary headings stay ordinary.
{
  const { runDir, sast } = makeRun()
  edit(join(sast, 'sqli-results.md'), t => t.replace('## Round 1', '# SQLi Results: [Demo]\n\n## Round 1')
    + '\n### Files read\n#### Vulnerable code (a.py:1)\n### Use of items[0]\n')
  assert.equal(await problems(runDir), '')
}

// Two hunters unsure about the same line are two findings; one record cannot stand for both.
{
  const { runDir, sast } = makeRun()
  const unsure = base.findings.find(f => f.challengeVerdict === 'UNSURE')
  const other = hunters.find(h => h !== unsure.class)
  edit(join(sast, other + '-results.md'), t => t
    + `\n### [UNSURE] Other doubt (${unsure.path}:${unsure.line})\n**Challenge:** unclear.\n`)
  const lost = new RegExp(other + ' ' + unsure.path + ':' + unsure.line + ' is missing from deduped')
  assert.match(await problems(runDir, 'dedupe'), lost)
  assert.match(await problems(runDir, 'report'), lost)
}
// So every record in deduped.md names its class, UNSURE included.
{
  const { runDir, sast } = makeRun()
  edit(join(sast, 'deduped.md'), t => t.replace(/(### \[UNSURE\][^\n]*\n)\*\*Class:\*\*[^\n]*\n/, '$1'))
  assert.match(await problems(runDir, 'dedupe'), /\[UNSURE\].*has no \*\*Class:\*\*/)
}

// Locations as agents really write them: route-group parens, ranges, the absolute work path.
{
  const { runDir, sast } = makeRun()
  const add = loc => `\n### [NOT-A-DEFECT] Odd (but safe) (${loc})\n**Challenge:** safe.\n`
  edit(join(sast, 'sqli-results.md'), t => t + add(join(runDir, 'work') + '/app/(auth)/page.tsx:7-9'))
  assert.match(await problems(runDir), /app\/\(auth\)\/page\.tsx:7 is missing from report-data\.json/)
}

// CLI: exit 1 and name the problem, so the agent that caused it can fix it.
{
  const { runDir, sast } = makeRun()
  const run = () => spawnSync('node', [script, '--run-dir', runDir, '--stage', 'report', '--hunters', hunters.join(',')], { encoding: 'utf8' })
  assert.equal(run().status, 0)
  rmSync(join(sast, 'deduped.md'))
  const failed = run()
  assert.equal(failed.status, 1)
  assert.match(failed.stdout, /deduped\.md is missing/)
}
console.log('PASS reconcile-findings')

// Hunt and Challenge check one results file each, right after writing it.
{
  const { runDir, sast } = makeRun()
  const stage = (stage, cls = 'sqli') => reconcileFindings({ runDir, stage, cls })
  const file = join(sast, 'sqli-results.md')
  writeFileSync(file, '## Round 1\n### [FINDING] One (a.py:1)\n**Confidence:** high\n### [FINDING] Two (a.py:2)\n')
  assert.deepEqual(await stage('hunt'), { stage: 'hunt', problems: [], toChallenge: 2 })
  assert.equal((await stage('challenge')).problems.length, 2, 'not challenged yet')
  edit(file, t => t.replaceAll('[FINDING]', '[DEFECT]').replace('(a.py:1)\n', '(a.py:1)\n**Challenge:** real.\n'))
  assert.match((await stage('challenge')).problems.join('\n'), /a\.py:2 has no \*\*Challenge:\*\* reason/)
  // Only findings of a later round are still open.
  edit(file, t => t + '\n## Round 2\n### [FINDING] Three (a.py:3)\n')
  assert.equal((await stage('hunt')).toChallenge, 1)
  edit(file, t => t + '\n### [FINDING] No place\n')
  assert.match((await stage('hunt')).problems.join('\n'), /no \(path:line\)/)
  assert.match((await stage('hunt', 'xxe')).problems.join('\n'), /xxe-results\.md is missing/)
  await assert.rejects(stage('hunt', '../x'), /class/)
}
// Dedupe hands the defects to Trace, each with its own id.
{
  const { runDir } = makeRun()
  const defects = base.findings.filter(f => f.challengeVerdict === 'DEFECT')
  assert.deepEqual((await check(runDir, 'dedupe')).defects, defects.map((f, i) => (
    { id: 'T' + (i + 1), class: f.class, file: f.path, line: f.line, title: f.title })))
}
console.log('PASS reconcile-findings per-file stages')

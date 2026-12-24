import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { cases, checkPlaces, copyClean, isHint, prepareCase } from '../../evals/secaudit/prepare.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const script = join(root, 'evals', 'secaudit', 'prepare.mjs')
const temp = t => {
  const folder = mkdtempSync(join(tmpdir(), 'eval-cases-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  return folder
}

test('the pilot holds three real cases per class, one in each language group, and seventeen made-up ones', () => {
  assert.equal(new Set(cases.map(item => item.id)).size, cases.length)
  const real = cases.filter(item => item.kind === 'real')
  for (const name of ['sqli', 'idor', 'ssrf', 'pathtraversal']) {
    assert.deepEqual(real.filter(item => item.class === name).map(item => item.language).sort(), ['Go', 'Python', 'TypeScript'], name)
  }
  assert.equal(cases.filter(item => item.kind === 'synthetic').length, 17)
})

test('real cases pin full commits and were published after the model cutoff', () => {
  for (const item of cases.filter(({ kind }) => kind === 'real')) {
    assert.match(item.vulnerable, /^[0-9a-f]{40}$/, item.id)
    assert.match(item.fixed, /^[0-9a-f]{40}$/, item.id)
    assert.ok(item.publishedOn >= '2026-11-01', item.id)
    assert.match(item.fixedOn, /^\d{4}-\d{2}-\d{2}$/, item.id)
  }
})

test('made-up cases build two clean copies and keep every label', async t => {
  const out = temp(t)
  for (const item of cases.filter(({ kind }) => kind === 'synthetic')) {
    await prepareCase(item, out)
    assert.deepEqual(readdirSync(join(out, item.id)).sort(), ['a', 'b'])
  }
})

test('a wrong label is reported for either copy', t => {
  const out = temp(t)
  for (const [copy, text] of [['a', 'safe()'], ['b', 'unsafe()']]) {
    mkdirSync(join(out, copy))
    writeFileSync(join(out, copy, 'x.js'), text)
  }
  const problems = checkPlaces({ id: 'x', places: [{ file: 'x.js', code: 'unsafe()' }] }, out)
  assert.equal(problems.length, 2)
})

test('files that give the answer away are left out, and source folders with similar names stay', t => {
  const from = temp(t)
  for (const path of ['SECURITY.md', 'CLAUDE.md', 'security/check.go', 'security/check_test.go', 'tests/a.py', 'src/release.js', 'skip/me.js']) {
    mkdirSync(dirname(join(from, path)), { recursive: true })
    writeFileSync(join(from, path), '')
  }
  const to = join(temp(t), 'copy')
  copyClean(from, to, ['skip'])
  assert.deepEqual(readdirSync(to).sort(), ['security', 'src'])
  assert.deepEqual(readdirSync(join(to, 'security')), ['check.go'])
  assert.ok(existsSync(join(to, 'src', 'release.js')))
  for (const name of ['.git', '.claude', '.mcp.json', 'CLAUDE.local.md', 'AGENTS.md']) assert.equal(isHint(name), true, name)
})

test('the script refuses a folder inside a Git repository or one that holds files', t => {
  const inside = spawnSync(process.execPath, [script, join(root, 'evals', 'out')], { encoding: 'utf8' })
  assert.equal(inside.status, 1)
  assert.match(inside.stderr, /inside a Git repository/)
  const full = temp(t)
  writeFileSync(join(full, 'mine.txt'), 'keep')
  const used = spawnSync(process.execPath, [script, full], { encoding: 'utf8' })
  assert.match(used.stderr, /not empty/)
  assert.equal(readFileSync(join(full, 'mine.txt'), 'utf8'), 'keep')
})

test('the script prepares a single case by id', t => {
  const out = join(temp(t), 'out')
  assert.match(execFileSync(process.execPath, [script, out, 'syn-01'], { encoding: 'utf8' }), /1 of 1 cases ready/)
  assert.deepEqual(readdirSync(out), ['syn-01'])
})

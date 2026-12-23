#!/usr/bin/env node
// Builds the evaluation cases in a folder outside any Git repository:
//   node evals/secaudit/prepare.mjs <new-folder> [case-id ...]
// Each case gets two copies: a (with the flaw) and b (fixed). The names are neutral on purpose.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
export const { cases } = JSON.parse(readFileSync(join(here, 'cases.json'), 'utf8'))

// Files that would give the answer away, or give instructions to the auditing agent.
const HINTS = [
  /^\.(git|github|claude|cursor|agents|codex|mcp\.json)$/,
  /^(change|changes|changelog|history|release|releases|security|agents|claude|gemini)[^/]*\.(md|rst|txt)$/i,
  /^(test|tests|__tests__|testdata|testutil)$/,
  /(_test\.go|\.(test|spec)\.[cm]?[jt]sx?)$/,
  /^(test_.*|.*_test|conftest)\.py$/,
]

export const isHint = name => HINTS.some(pattern => pattern.test(name))

export function copyClean(from, to, drop = [], keepName = null) {
  const dropped = new Set(drop.map(path => path.split('/').join(sep)))
  const filter = path => (basename(path) === keepName || !isHint(basename(path))) && !lstatSync(path).isSymbolicLink() && !dropped.has(relative(from, path))
  mkdirSync(to, { recursive: true })
  for (const name of readdirSync(from)) {
    const source = join(from, name)
    if (filter(source)) cpSync(source, join(to, name), { recursive: true, filter })
  }
}

/** Paths under root that no entry of keep covers. */
function keepOnly(root, keep, folder = '') {
  return readdirSync(join(root, folder), { withFileTypes: true }).flatMap(({ name }) => {
    const path = folder ? `${folder}/${name}` : name
    if (keep.includes(path)) return []
    return keep.some(item => item.startsWith(`${path}/`)) ? keepOnly(root, keep, path) : [path]
  })
}

async function download(repo, commit, to) {
  const url = `${repo.replace('https://github.com/', 'https://codeload.github.com/')}/tar.gz/${commit}`
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  const work = mkdtempSync(join(tmpdir(), 'secaudit-eval-'))
  try {
    writeFileSync(join(work, 'source.tgz'), Buffer.from(await response.arrayBuffer()))
    // Relative names: Windows tar reads "C:" in an absolute path as a host name.
    execFileSync('tar', ['-xzf', 'source.tgz', '--strip-components', '1', '-C', relative(work, to) || '.'], { cwd: work })
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

const read = path => existsSync(path) ? readFileSync(path, 'utf8').replaceAll('\r\n', '\n') : ''

/** Every labelled place must exist in copy a and be gone from copy b. */
export function checkPlaces(item, folder) {
  return [...item.places, ...(item.also ?? [])].flatMap(({ file, code }) => [
    ...(read(join(folder, 'a', file)).includes(code) ? [] : [`${item.id}: ${file} lacks the labelled code in copy a: ${code}`]),
    ...(read(join(folder, 'b', file)).includes(code) ? [`${item.id}: ${file} still has the labelled code in copy b: ${code}`] : []),
  ])
}

export async function prepareCase(item, out) {
  const folder = join(out, item.id)
  if (item.kind === 'synthetic') {
    const source = join(here, item.source)
    // Pipeline files are the subject of these cases, not a hint.
    const keepName = item.class === 'cicd' ? '.github' : null
    copyClean(join(source, 'vulnerable'), join(folder, 'a'), [], keepName)
    copyClean(join(source, 'vulnerable'), join(folder, 'b'), [], keepName)
    copyClean(join(source, 'fixed'), join(folder, 'b'), [], keepName)
  } else {
    for (const [name, commit] of [['a', item.vulnerable], ['b', item.fixed]]) {
      const raw = mkdtempSync(join(tmpdir(), 'secaudit-eval-'))
      try {
        await download(item.repo, commit, raw)
        copyClean(raw, join(folder, name), [
          ...(item.drop ?? []), ...(name === 'a' ? item.onlyInFixed ?? [] : []), ...keepOnly(raw, item.keep),
        ])
      } finally {
        rmSync(raw, { recursive: true, force: true })
      }
    }
  }
  const problems = checkPlaces(item, folder)
  if (problems.length) throw new Error(problems.join('\n'))
}

function insideGit(folder) {
  for (let at = folder; ; at = dirname(at)) {
    if (existsSync(join(at, '.git'))) return true
    if (at === dirname(at)) return false
  }
}

async function main([target, ...ids]) {
  if (!target) throw new Error('Usage: node evals/secaudit/prepare.mjs <new-folder> [case-id ...]')
  const out = resolve(target)
  if (insideGit(out)) throw new Error(`${out} is inside a Git repository. Choose a folder outside it.`)
  if (existsSync(out) && readdirSync(out).length) throw new Error(`${out} is not empty. Choose a new folder.`)
  const unknown = ids.filter(id => !cases.some(item => item.id === id))
  if (unknown.length) throw new Error(`Unknown case: ${unknown.join(', ')}`)
  const chosen = ids.length ? cases.filter(item => ids.includes(item.id)) : cases
  const results = await Promise.allSettled(chosen.map(item => prepareCase(item, out)))
  const failed = results.flatMap((result, i) => result.status === 'rejected' ? [`${chosen[i].id}: ${result.reason.message}`] : [])
  console.log(`${chosen.length - failed.length} of ${chosen.length} cases ready in ${out}`)
  if (failed.length) throw new Error(failed.join('\n'))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1 })
}

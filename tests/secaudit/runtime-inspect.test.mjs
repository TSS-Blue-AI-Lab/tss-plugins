// tests/runtime-inspect.test.mjs
import { mkdtempSync, mkdirSync, writeFileSync, realpathSync, existsSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'plugins', 'secaudit')
const cli = join(repoRoot, 'skills/run/scripts/secaudit-runtime.mjs')

// `realpathSync.native`, not `realpathSync`, in every runtime test that compares a fixture
// path against the runtime's own output. The runtime canonicalizes with `realpath` from
// node:fs/promises, which routes to libuv (GetFinalPathNameByHandleW on Windows) and expands
// 8.3 short names; the JS walker behind plain `realpathSync` leaves them intact. On a Windows
// runner os.tmpdir() is C:\Users\RUNNER~1\..., so mixing the two compares RUNNER~1 against
// runneradmin. Identical behaviour on POSIX.
const target = realpathSync.native(mkdtempSync(join(tmpdir(), 'secaudit inspect-'))) // space on purpose
writeFileSync(join(target, 'package.json'), '{}', 'utf8')
writeFileSync(join(target, 'app.js'), 'let x = 1\n', 'utf8')
mkdirSync(join(target, 'node_modules'))
writeFileSync(join(target, 'node_modules', 'dep.js'), 'x', 'utf8')

const out = JSON.parse(execFileSync('node', [cli, 'inspect', '--target', target]).toString('utf8'))
assert.strictEqual(out.target, target)
assert.strictEqual(out.coverage.sourceFiles, 1) // app.js only; .json is not a source extension
assert.deepStrictEqual(out.manifests, ['package.json'])
assert.strictEqual(out.extensions['.js'], 1)
assert.strictEqual(out.extensions['.json'], 1)
assert.deepStrictEqual(out.exclusionsApplied, ['node_modules'])
assert.ok(Array.isArray(out.exclusionPolicy) && out.exclusionPolicy.includes('.secaudit'))
// The artifact-root notice depends on where the process is standing, which says nothing about
// the corpus; every "no findings" warning assertion below filters it out and it gets its own
// dedicated case further down.
const corpusWarnings = w => w.filter(x => !x.startsWith('reports will be written to'))
assert.deepStrictEqual(corpusWarnings(out.warnings), [])

// Pipeline files run commands: they are listed, counted, and can be audited on their own.
{
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'secaudit-pipelines-')))
  mkdirSync(join(dir, '.github', 'workflows'), { recursive: true })
  for (const name of ['.github/workflows/ci.yml', '.github/dependabot.yml', '.gitlab-ci.yml', 'docker-compose.yml', 'azure-pipelines-release.yaml']) {
    writeFileSync(join(dir, name), 'a: 1\n', 'utf8')
  }
  const inspect = (...args) => JSON.parse(execFileSync('node', [cli, 'inspect', '--target', dir, ...args]).toString('utf8'))
  assert.deepStrictEqual(inspect().manifests, ['.github/workflows/ci.yml', '.gitlab-ci.yml', 'azure-pipelines-release.yaml'])
  assert.strictEqual(inspect().coverage.sourceFiles, 3)
  assert.strictEqual(inspect('--scope', '.github').coverage.sourceFiles, 1)
}

// How the target was arrived at, so the SKILL can tell "the user named this path" apart from
// "the runtime guessed it" and only gate the guess behind a confirmation.
assert.strictEqual(out.targetSource, 'explicit')

// Omitted --target, cwd inside a git repo → the repo root, flagged as a guess. A subdirectory
// must resolve upward to the root, which is exactly the widening that needs confirming.
const repo = realpathSync.native(mkdtempSync(join(tmpdir(), 'secaudit-repo-')))
mkdirSync(join(repo, '.git'))
mkdirSync(join(repo, 'sub'))
writeFileSync(join(repo, 'sub', 'app.js'), 'let x = 1\n', 'utf8')
const guessed = JSON.parse(
  execFileSync('node', [cli, 'inspect'], { cwd: join(repo, 'sub') }).toString('utf8'))
assert.strictEqual(guessed.target, repo)
assert.strictEqual(guessed.targetSource, 'gitToplevel')

// A submodule's .git is a file, not a directory; the walk stops there rather than climbing
// into the superproject, so a submodule audit is still the submodule.
const sub = join(repo, 'mod')
mkdirSync(sub)
writeFileSync(join(sub, '.git'), 'gitdir: ../.git/modules/mod\n', 'utf8')
writeFileSync(join(sub, 'app.js'), 'let x = 1\n', 'utf8')
const inSub = JSON.parse(execFileSync('node', [cli, 'inspect'], { cwd: sub }).toString('utf8'))
assert.strictEqual(inSub.target, sub, 'submodule root wins over the superproject')
assert.strictEqual(inSub.targetSource, 'gitToplevel')

// Omitted --target with no git anywhere above → cwd, still a guess but a different one.
const bare = realpathSync.native(mkdtempSync(join(tmpdir(), 'secaudit-bare-')))
writeFileSync(join(bare, 'app.js'), 'let x = 1\n', 'utf8')
const bareOut = JSON.parse(execFileSync('node', [cli, 'inspect'], { cwd: bare }).toString('utf8'))
assert.strictEqual(bareOut.target, bare)
assert.strictEqual(bareOut.targetSource, 'cwd')

// Read-only: inspect must not create .secaudit or anything else in the target.
assert.ok(!existsSync(join(target, '.secaudit')))
assert.deepStrictEqual(readdirSync(target).sort(), ['app.js', 'node_modules', 'package.json'])

// Zero source files → a warning, still exit 0.
const emptyTarget = realpathSync.native(mkdtempSync(join(tmpdir(), 'secaudit-empty-')))
writeFileSync(join(emptyTarget, 'README.rst'), 'docs only', 'utf8')
const emptyOut = JSON.parse(
  execFileSync('node', [cli, 'inspect', '--target', emptyTarget]).toString('utf8'))
assert.deepStrictEqual(corpusWarnings(emptyOut.warnings),
  ['no recognized source files under target'])

// An undeclared secaudit run marker hides a whole subtree from the audit. inspect is
// read-only reconnaissance so it stays exit 0, but the anomaly must be impossible to miss:
// the SKILL tells the operator to surface `warnings` verbatim, so it has to land there.
const plantedTarget = realpathSync.native(mkdtempSync(join(tmpdir(), 'secaudit-planted-')))
writeFileSync(join(plantedTarget, 'app.js'), 'let x = 1\n', 'utf8')
mkdirSync(join(plantedTarget, 'hidden'))
writeFileSync(join(plantedTarget, 'hidden', 'evil.js'), 'evil()\n', 'utf8')
writeFileSync(join(plantedTarget, 'hidden', 'secaudit-run.json'),
  JSON.stringify({ marker: 'secaudit-run', formatVersion: 1 }), 'utf8')
const planted = JSON.parse(
  execFileSync('node', [cli, 'inspect', '--target', plantedTarget]).toString('utf8'))
assert.deepStrictEqual(planted.excludedRunDirs, ['hidden'])
assert.strictEqual(planted.coverage.sourceFiles, 1, 'hidden/evil.js is excluded from coverage')
assert.ok(planted.warnings.some(w => w.includes('hidden') && w.includes('secaudit-run.json')),
  'inspect must warn loudly about undeclared run-marker directories, got: '
  + JSON.stringify(planted.warnings))

// Failure contract: exit 1, one JSON error line on stdout, stable code.
let failed = null
try {
  execFileSync('node', [cli, 'inspect', '--target', join(target, 'missing')], { stdio: 'pipe' })
} catch (err) { failed = err }
assert.ok(failed, 'missing target must exit non-zero')
assert.strictEqual(JSON.parse(failed.stdout.toString('utf8')).error.code, 'E_TARGET_MISSING')

// Unknown flags fail loud; --help prints usage and exits 0.
let badFlag = null
try {
  execFileSync('node', [cli, 'inspect', '--tragte', target], { stdio: 'pipe' })
} catch (err) { badFlag = err }
assert.strictEqual(JSON.parse(badFlag.stdout.toString('utf8')).error.code, 'E_USAGE')
assert.match(execFileSync('node', [cli, 'inspect', '--help']).toString('utf8'), /Usage:/)

// Where the report will land is the one thing about a run that cannot be discovered afterwards
// by looking in the repository, so inspect reports it before any spend. A target that is its own
// repository keeps everything inside itself and says nothing.
const ownRepo = JSON.parse(
  execFileSync('node', [cli, 'inspect', '--target', repo], { cwd: repo }).toString('utf8'))
assert.strictEqual(ownRepo.artifactRoot, repo)
assert.strictEqual(ownRepo.artifactRootSource, 'targetGitRoot')
assert.ok(!ownRepo.warnings.some(w => w.startsWith('reports will be written to')))

// A staged copy is in no repository, so the run follows the repository the operator is standing
// in — and that redirection has to be visible up front.
const stagedCopy = realpathSync.native(mkdtempSync(join(tmpdir(), 'secaudit-staged-')))
writeFileSync(join(stagedCopy, 'app.js'), 'let x = 1\n', 'utf8')
const stagedOut = JSON.parse(
  execFileSync('node', [cli, 'inspect', '--target', stagedCopy], { cwd: repo }).toString('utf8'))
assert.strictEqual(stagedOut.artifactRoot, repo)
assert.strictEqual(stagedOut.artifactRootSource, 'cwdGitRoot')
assert.ok(stagedOut.warnings.some(w => w.includes(join(repo, '.secaudit', 'runs'))),
  'inspect must name the run directory when it lands outside the audited tree, got: '
  + JSON.stringify(stagedOut.warnings))

console.log('PASS runtime-inspect')

// Folders that may be source or build output are named when Git cannot settle it.
{
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'secaudit undecided-')))
  writeFileSync(join(root, 'app.js'), 'x\n', 'utf8')
  mkdirSync(join(root, 'bin'))
  writeFileSync(join(root, 'bin', 'cli.js'), 'x\n', 'utf8')
  const result = JSON.parse(execFileSync('node', [cli, 'inspect', '--target', root]).toString('utf8'))
  assert.ok(result.warnings.some(w => /NOT AUDITED: bin\b/.test(w)), result.warnings.join('\n'))
}

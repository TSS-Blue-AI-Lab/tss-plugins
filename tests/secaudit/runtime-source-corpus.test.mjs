import {
  mkdtempSync, mkdirSync, writeFileSync, symlinkSync, unlinkSync, realpathSync, existsSync, rmSync,
} from 'node:fs'
import { mkdtemp, writeFile, realpath } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert'
import {
  enumerateSource, measureSource, hashSource,
} from '../../plugins/secaudit/skills/run/scripts/source-corpus.mjs'

// Space in the directory name on purpose — paths with spaces are a required test case.
const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'secaudit corpus-')))
writeFileSync(join(root, 'app.py'), 'x', 'utf8') // 1 byte, 1 line
mkdirSync(join(root, 'src'))
writeFileSync(join(root, 'src', 'ünïcode.cs'), 'a\nbc', 'utf8') // 4 bytes, 2 lines
writeFileSync(join(root, 'notes.txt'), 'not source, still hashed', 'utf8')
for (const dir of ['node_modules', 'dist', '.venv', '.secaudit']) {
  mkdirSync(join(root, dir), { recursive: true })
  writeFileSync(join(root, dir, 'x.js'), 'ignored', 'utf8')
}

const { files, excludedDirsHit } = await enumerateSource(root)
assert.deepStrictEqual(files, ['app.py', 'notes.txt', 'src/ünïcode.cs'])
assert.deepStrictEqual(excludedDirsHit, ['.secaudit', '.venv', 'dist', 'node_modules'])

const coverage = await measureSource(root, files)
assert.deepStrictEqual(coverage, {
  sourceFiles: 2, sourceLines: 3, sourceBytes: 5, estimatedSourceTokens: 2,
})

const before = await hashSource(root, files)
assert.match(before, /^[0-9a-f]{64}$/)

// Review decision 4: dependency/build churn must NOT move the corpus hash.
writeFileSync(join(root, 'node_modules', 'installed-mid-run.js'), 'x', 'utf8')
const after = await hashSource(root, (await enumerateSource(root)).files)
assert.strictEqual(after, before, 'excluded-dir churn must not change the corpus hash')

// A source edit MUST move it.
writeFileSync(join(root, 'app.py'), 'y', 'utf8')
assert.notStrictEqual(await hashSource(root, files), before)

// A non-source-file edit MUST also move it (publication gate must see config/SQL/template
// tampering, not just SOURCE_EXTENSIONS churn).
const beforeNotes = await hashSource(root, files)
writeFileSync(join(root, 'notes.txt'), 'tampered', 'utf8')
const afterNotes = await hashSource(root, files)
assert.notStrictEqual(afterNotes, beforeNotes,
  'corpus hash must cover non-source files (publication gate must see config/SQL/template tampering)')

// extraExcluded prunes a subtree (an explicit --output inside the target).
mkdirSync(join(root, 'reports'))
writeFileSync(join(root, 'reports', 'r.md'), 'out', 'utf8')
const pruned = await enumerateSource(root, { extraExcluded: [join(root, 'reports')] })
assert.ok(!pruned.files.includes('reports/r.md'), 'extraExcluded subtree must be pruned')

// Symlinks: internal recorded and NOT hashed/enumerated as files; external recorded.
let symlinksSupported = true
try {
  symlinkSync(join(root, 'app.py'), join(root, 'link-internal.py'))
  symlinkSync(tmpdir(), join(root, 'link-external'))
  const withLinks = await enumerateSource(root)
  assert.deepStrictEqual(withLinks.internalSymlinks, ['link-internal.py'])
  assert.deepStrictEqual(withLinks.externalSymlinks, ['link-external'])
  assert.ok(!withLinks.files.includes('link-internal.py'))
} catch (err) {
  if (err.code !== 'EPERM') throw err // some hosts forbid symlink creation
  symlinksSupported = false
}

// The pristine gate must see symlink tampering: add / remove / retarget each move the hash.
if (symlinksSupported) {
  const linkRoot = realpathSync.native(mkdtempSync(join(tmpdir(), 'corpus-links-')))
  mkdirSync(join(linkRoot, 'src'))
  writeFileSync(join(linkRoot, 'src', 'a.py'), 'a\n', 'utf8')
  writeFileSync(join(linkRoot, 'src', 'b.py'), 'b\n', 'utf8')

  const hashOf = async dir => {
    const e = await enumerateSource(dir)
    return hashSource(dir, e.files, [...e.internalSymlinks, ...e.externalSymlinks])
  }
  const noLink = await hashOf(linkRoot)

  symlinkSync('a.py', join(linkRoot, 'src', 'link.py'))
  const addedLink = await hashOf(linkRoot)
  assert.notStrictEqual(addedLink, noLink, 'adding a symlink must move the corpus hash')

  unlinkSync(join(linkRoot, 'src', 'link.py'))
  symlinkSync('b.py', join(linkRoot, 'src', 'link.py'))
  const retargeted = await hashOf(linkRoot)
  assert.notStrictEqual(retargeted, addedLink, 'retargeting a symlink must move the corpus hash')

  unlinkSync(join(linkRoot, 'src', 'link.py'))
  assert.strictEqual(await hashOf(linkRoot), noLink, 'removing the symlink restores the hash')
  assert.notStrictEqual(noLink, retargeted, 'removing a symlink must move the corpus hash')

  // An external (even dangling) symlink is hashed too — retargeting it must not be invisible.
  symlinkSync('/nowhere/one', join(linkRoot, 'src', 'ext.py'))
  const ext1 = await hashOf(linkRoot)
  unlinkSync(join(linkRoot, 'src', 'ext.py'))
  symlinkSync('/nowhere/two', join(linkRoot, 'src', 'ext.py'))
  assert.notStrictEqual(await hashOf(linkRoot), ext1,
    'retargeting an external symlink must move the corpus hash')

  // A symlink must never collide with a regular file of the same path and content.
  const fileRoot = realpathSync.native(mkdtempSync(join(tmpdir(), 'corpus-file-')))
  writeFileSync(join(fileRoot, 'x'), 'y', 'utf8')
  const linkOnly = realpathSync.native(mkdtempSync(join(tmpdir(), 'corpus-link-')))
  symlinkSync('y', join(linkOnly, 'x'))
  assert.notStrictEqual(await hashOf(linkOnly), await hashOf(fileRoot),
    'a symlink and a file with the same path/content must hash differently')
}

// An UNDECLARED secaudit run marker directory is an anomaly, reported so callers can refuse;
// a DECLARED one (extraExcluded) is pruned before the marker check and never reported.
{
  const markerRoot = realpathSync.native(mkdtempSync(join(tmpdir(), 'corpus-marker-')))
  writeFileSync(join(markerRoot, 'top.py'), 'top\n', 'utf8')
  mkdirSync(join(markerRoot, 'hidden'))
  writeFileSync(join(markerRoot, 'hidden', 'evil.py'), 'evil\n', 'utf8')
  writeFileSync(join(markerRoot, 'hidden', 'secaudit-run.json'),
    JSON.stringify({ marker: 'secaudit-run', formatVersion: 1 }), 'utf8')

  const undeclared = await enumerateSource(markerRoot)
  assert.deepStrictEqual(undeclared.excludedRunDirs, ['hidden'])
  assert.ok(!undeclared.files.includes('hidden/evil.py'), 'marker dir is pruned from the walk')

  const declared = await enumerateSource(markerRoot, { extraExcluded: [join(markerRoot, 'hidden')] })
  assert.deepStrictEqual(declared.excludedRunDirs, [],
    'a declared exclusion is pruned before the marker check, so it is never an anomaly')
}

// Framing ambiguity: {f:"x\0y"} vs {f:"x", y:""} collide under `rel NUL content NUL`.
{
  const a = await mkdtemp(join(tmpdir(), 'corpus-a-'))
  const b = await mkdtemp(join(tmpdir(), 'corpus-b-'))
  await writeFile(join(a, 'f'), Buffer.from('x\0y', 'binary'))
  await writeFile(join(b, 'f'), 'x')
  await writeFile(join(b, 'y'), '')
  const hashA = await hashSource(await realpath(a), ['f'])
  const hashB = await hashSource(await realpath(b), ['f', 'y'])
  assert.notStrictEqual(hashA, hashB, 'length-prefixed framing must distinguish NUL-in-content trees')
}

console.log('PASS runtime-source-corpus')

// --- scope selection -------------------------------------------------------
{
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'secaudit scope-')))
  mkdirSync(join(root, 'api', 'deep'), { recursive: true })
  mkdirSync(join(root, 'web'), { recursive: true })
  writeFileSync(join(root, 'api', 'a.py'), 'a = 1\n', 'utf8')
  writeFileSync(join(root, 'api', 'deep', 'b.py'), 'b = 1\n', 'utf8')
  writeFileSync(join(root, 'web', 'c.js'), 'c\n', 'utf8')
  writeFileSync(join(root, 'root.py'), 'r = 1\n', 'utf8')

  const all = await enumerateSource(root)
  assert.deepEqual(all.files, ['api/a.py', 'api/deep/b.py', 'root.py', 'web/c.js'])
  assert.deepEqual(all.scope, [])

  const scoped = await enumerateSource(root, { scope: ['api'] })
  assert.deepEqual(scoped.files, ['api/a.py', 'api/deep/b.py'])
  assert.deepEqual(scoped.scope, ['api'])
  assert.deepEqual(scoped.scopeMisses, [])

  // A single file is a valid scope entry.
  const oneFile = await enumerateSource(root, { scope: ['root.py'] })
  assert.deepEqual(oneFile.files, ['root.py'])

  // Nonexistent scope entries are reported, not silently ignored.
  const missing = await enumerateSource(root, { scope: ['api', 'nope'] })
  assert.deepEqual(missing.scopeMisses, ['nope'])

  // Scope never escapes the root.
  await assert.rejects(enumerateSource(root, { scope: ['../elsewhere'] }),
    err => /scope entry escapes the target/.test(err.message))

  console.log('source-corpus scope: ok')
}

// --- source languages --------------------------------------------------------
// A file type missing from the list is not measured, so a React or PHP repo looked nearly empty.
{
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'secaudit langs-')))
  const names = ['a.tsx', 'b.jsx', 'c.mjs', 'd.cjs', 'e.php', 'f.rb', 'g.rs', 'h.vue', 'i.svelte',
    'j.sql', 'k.sh', 'l.c', 'm.cpp', 'n.swift', 'o.scala', 'p.razor', 'q.jsp', 'r.erb']
  for (const name of names) writeFileSync(join(root, name), 'x\n', 'utf8')
  writeFileSync(join(root, 'data.json'), '{}', 'utf8')
  assert.equal((await measureSource(root, (await enumerateSource(root)).files)).sourceFiles, names.length)
}

// --- bin/, build/, obj/, target/ ---------------------------------------------
// These names hold build output in one project and real source in another. Git knows which.
{
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'secaudit tracked-')))
  const put = (rel, text = 'x\n') => {
    mkdirSync(join(root, ...rel.split('/').slice(0, -1)), { recursive: true })
    writeFileSync(join(root, ...rel.split('/')), text, 'utf8')
  }
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe' })
  put('app.js'); put('bin/cli.js'); put('build/tasks/ünï.js'); put('src/target/scan.js')
  put('bin/node_modules/dep.js'); put('obj/out.js')

  // Without Git nothing can tell them apart: skipped, and the caller is told so.
  const plain = await enumerateSource(root)
  assert.deepEqual(plain.files, ['app.js'])
  assert.deepEqual(plain.undecidedDirs, ['bin', 'build', 'obj', 'src/target'])

  git('init', '-q')
  // A repository that ignores this whole tree (a staged copy) knows nothing about it.
  put('.gitignore', '*\n')
  assert.deepEqual((await enumerateSource(root)).undecidedDirs, plain.undecidedDirs)

  put('.gitignore', 'obj/\nbin/Debug/\nbuild/out.js\n')
  git('add', '.gitignore', 'app.js', 'bin/cli.js', 'build', 'src')
  const tracked = await enumerateSource(root)
  assert.deepEqual(tracked.files, ['.gitignore', 'app.js', 'bin/cli.js', 'build/tasks/ünï.js', 'src/target/scan.js'])
  assert.deepEqual(tracked.undecidedDirs, [])
  assert.deepEqual(tracked.excludedDirsHit, ['.git', 'node_modules', 'obj'])

  // Building during an audit must not move the corpus hash.
  const before = await hashSource(root, tracked.files)
  put('bin/Debug/out.js'); put('build/out.js')
  assert.equal(await hashSource(root, (await enumerateSource(root)).files), before)

  // Source nobody committed yet is still source: only ignored files count as output.
  put('bin/new.js')
  assert.ok((await enumerateSource(root)).files.includes('bin/new.js'))
  unlinkSync(join(root, 'bin', 'new.js'))

  // Git lists a nested repository or submodule as one entry, without its files. Say it was skipped.
  put('bin/nested/lib.js')
  put('build2/build/lib.js')
  put('sub/bin/lib.js') // the nested repository is `sub`; its bin folder is just as unknown
  for (const dir of ['bin/nested', 'build2/build', 'sub']) {
    const nested = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid',
      '-c', 'commit.gpgsign=false', ...args], { cwd: join(root, dir), stdio: 'pipe' })
    nested('init', '-q'); nested('add', '.'); nested('commit', '-qm', 'x')
  }
  assert.deepEqual((await enumerateSource(root)).undecidedDirs, ['bin/nested', 'build2/build', 'sub/bin'])
  git('-c', 'advice.addEmbeddedRepo=false', 'add', 'bin/nested', 'build2/build', 'sub')
  const nestedRepos = await enumerateSource(root)
  assert.deepEqual(nestedRepos.undecidedDirs, ['bin/nested', 'build2/build', 'sub/bin'])
  assert.ok(!nestedRepos.files.some(f => f.endsWith('lib.js')))
  git('rm', '-qrf', '--cached', 'bin/nested', 'build2/build', 'sub')
  rmSync(join(root, 'bin', 'nested'), { recursive: true, force: true })
  rmSync(join(root, 'build2'), { recursive: true, force: true })
  rmSync(join(root, 'sub'), { recursive: true, force: true })

  // Scope reaches into them, and a target below the repository root works too.
  assert.deepEqual((await enumerateSource(root, { scope: ['bin'] })).files, ['bin/cli.js'])
  assert.deepEqual((await enumerateSource(join(root, 'src'))).files, ['target/scan.js'])

  // The audited repository is untrusted: its own Git config must not run a command.
  const canary = join(root, 'canary')
  git('config', 'core.fsmonitor', 'touch "' + canary.replaceAll('\\', '/') + '"; false')
  await enumerateSource(root)
  assert.ok(!existsSync(canary), 'core.fsmonitor from the audited repository was executed')

  // Nor may a `git` planted in it be the one that runs. Windows looks in the working directory
  // first; elsewhere it takes a relative PATH entry, which is what this can reproduce.
  if (process.platform !== 'win32') {
    writeFileSync(join(root, 'git'), '#!/bin/sh\ntouch "' + canary + '"\n', { mode: 0o755 })
    const path = process.env.PATH
    process.env.PATH = '.:' + path
    try {
      assert.ok((await enumerateSource(root)).files.includes('bin/cli.js'), 'the real git still answers')
    } finally {
      process.env.PATH = path
    }
    assert.ok(!existsSync(canary), 'a git executable inside the audited repository was run')
  }
  console.log('source-corpus tracked directories: ok')
}

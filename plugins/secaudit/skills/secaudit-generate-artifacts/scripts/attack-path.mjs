// Turns one Trace answer into the parts the report shows. The path comes from an agent that read
// untrusted code, so a place counts only if it is a real line inside the source copy. A bad path is
// a warning, never a problem: the verdict and its reason stand without it.
import { readFile, realpath, stat } from 'node:fs/promises'
import { join, relative, resolve, sep } from 'node:path'

// deduped.md is parsed by its "**Label:**" marks, and this text can quote the audited code. Repeated
// until nothing changes, because removing one mark can join a split label into a whole one.
function withoutLabels(text) {
  let current = text
  let previous
  do {
    previous = current
    current = previous.replace(/\*{2,}(?=\s*[A-Za-z][\w ]*:)/g, '')
  } while (current !== previous)
  return current
}
const clean = value => (typeof value === 'string' ? withoutLabels(value.replace(/\s+/g, ' ')).trim() : '')
const PLACE = /^`?(.+?):(\d+)(?:-\d+)?`?$/
const NO_CONDITION = /^(none|n\/a|null)?\.?$/i
export const isNetworkPath = path => /^[\\/]{2}/.test(path)
const inside = (dir, path) => path.startsWith(dir + sep)

async function sourcePlace(value, work) {
  const [, file, number] = clean(value).match(PLACE) ?? []
  const line = Number(number)
  // Windows would contact the named server just to look the path up.
  if (!file || line < 1 || isNetworkPath(file)) return null
  try {
    const root = await realpath(work)
    // Links are followed first, so one that leaves the copy is seen for what it is.
    const path = await realpath(resolve(root, file.replaceAll('\\', '/')))
    // sast/ holds the audit's own notes, not source.
    if (!inside(root, path) || inside(join(root, 'sast'), path) || !(await stat(path)).isFile()) return null
    const lines = (await readFile(path, 'utf8')).replace(/\n$/, '').split('\n').length
    return line <= lines ? relative(root, path).replaceAll(sep, '/') + ':' + line : null
  } catch {
    return null   // no such file: the caller warns
  }
}

async function readPath({ path, verdict }, work) {
  const absent = path == null || (Array.isArray(path) && path.length === 0)
  if (absent) return { attackPath: null, warnings: verdict === 'REACHABLE' ? ['has no path'] : [] }
  if (!Array.isArray(path) || path.some(s => !clean(s?.step))) {
    return { attackPath: null, warnings: ['has a malformed path, which was left out'] }
  }
  const attackPath = await Promise.all(path.map(async ({ step, at }) => (
    { step: clean(step), at: at == null || at === '' ? null : await sourcePlace(at, work) })))
  const warnings = path
    .filter(({ at }, i) => at != null && at !== '' && attackPath[i].at === null)
    .map(({ at }) => 'names a place that is not in the source: ' + clean(String(at)))
  return { attackPath, warnings }
}

export async function readTraceDetails(answer, work) {
  const traceReason = clean(answer.evidence)
  if (answer.verdict === 'UNREACHABLE') {
    return { attackPath: null, condition: null, traceReason, traceEvidence: traceReason, warnings: [] }
  }
  const { attackPath, warnings } = await readPath(answer, work)
  const said = clean(answer.condition)
  const condition = NO_CONDITION.test(said) ? null : said
  const steps = attackPath?.map(({ step, at }) => (at ? `${step} (${at})` : step)).join(' → ')
  const traceEvidence = [steps, condition && 'Only if: ' + condition, traceReason].filter(Boolean).join(' — ')
  return { attackPath, condition, traceReason, traceEvidence, warnings }
}

#!/usr/bin/env node
// Compares saved runs with the labels: node evals/secaudit/score.mjs <results-folder>
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cases } from './prepare.mjs'

const same = (path, file) => path.replaceAll('\\', '/').replace(/^\.\//, '').endsWith(file)

/** Where the auditor put a finding. */
export function bucket(finding) {
  if (finding.challengeVerdict === undefined) return finding.uncertain ? 'needs a check' : 'reported' // plain agent
  if (finding.challengeVerdict === 'NOT-A-DEFECT') return 'dropped by Challenge'
  if (finding.traceVerdict === 'UNREACHABLE') return 'dropped by Trace'
  return finding.traceVerdict === 'REACHABLE' ? 'reported' : 'needs a check'
}

/**
 * Matches by file and class. That is a first pass: a person confirms each match,
 * because a file can hold a second flaw of the same class.
 */
export function score(item, run) {
  const at = (places, wanted) => run.findings.filter(finding =>
    finding.class === wanted && places.some(({ file }) => same(finding.path, file)))
  const labelled = at(item.places, item.class)
  const known = new Set([...labelled, ...(item.also ?? []).flatMap(place => at([place], place.class))])
  const order = ['reported', 'needs a check', 'dropped by Trace', 'dropped by Challenge']
  return {
    outcome: order.find(name => labelled.some(finding => bucket(finding) === name)) ?? 'not found',
    others: run.findings.filter(finding => !known.has(finding) && ['reported', 'needs a check'].includes(bucket(finding))),
    labelled,
  }
}

export function tokens(usage) {
  return Object.values(usage ?? {}).reduce((sum, use) => ({
    fresh: sum.fresh + use.inputTokens + use.cacheCreationInputTokens + use.outputTokens,
    cached: sum.cached + use.cacheReadInputTokens,
    dollars: sum.dollars + use.costUSD,
  }), { fresh: 0, cached: 0, dollars: 0 })
}

function main([folder]) {
  if (!folder) throw new Error('Usage: node evals/secaudit/score.mjs <results-folder>')
  for (const name of readdirSync(folder).filter(file => /-\d+\.json$/.test(file)).sort()) {
    const run = JSON.parse(readFileSync(join(folder, name), 'utf8'))
    const { outcome, others, labelled } = score(cases.find(item => item.id === run.case), run)
    const { fresh, cached, dollars } = tokens(run.usage)
    console.log(`${name.replace('.json', '').padEnd(24)} ${outcome.padEnd(21)} other findings: ${String(others.length).padEnd(3)} ` +
      `${Math.round(fresh / 1000)}k new + ${Math.round(cached / 1000)}k cached tokens, $${dollars.toFixed(2)}, ${run.minutes} min` +
      (labelled.length ? `  [${labelled.map(finding => `${finding.path}:${finding.line}`).join(', ')}]` : ''))
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2))

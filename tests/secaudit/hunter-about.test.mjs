// Every hunter ships an about.json: the text the Workbench shows people about that hunter.
// This checks presence and shape. It cannot tell whether the text still matches the skill.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { readHunters } from '../../plugins/secaudit/skills/issues/scripts/hunter-catalog.mjs'
import { ALL_HUNTERS } from '../../plugins/secaudit/skills/secaudit-generate-artifacts/scripts/report-contract.mjs'

const SKILLS = new URL('../../plugins/secaudit/skills/', import.meta.url)
const GROUPS = ['Access and identity', 'Injection', 'Files and network', 'Data and logic']
const FIELDS = ['name', 'group', 'summary', 'looksFor', 'method', 'ignores']
const isText = value => typeof value === 'string' && value.trim() === value && value.length > 0

const folders = readdirSync(SKILLS)
  .filter(name => name.startsWith('sast-hunter-'))
  .map(name => name.slice('sast-hunter-'.length))
assert.deepEqual(folders.sort(), [...ALL_HUNTERS].sort(), 'hunter folders match the hunter list')

const names = ALL_HUNTERS.map(hunter => {
  const about = JSON.parse(readFileSync(new URL(`sast-hunter-${hunter}/about.json`, SKILLS), 'utf8'))
  assert.deepEqual(Object.keys(about), FIELDS, `${hunter}: fields`)
  for (const field of ['name', 'summary', 'method', 'ignores']) {
    assert.ok(isText(about[field]), `${hunter}: ${field} must be text`)
  }
  assert.ok(GROUPS.includes(about.group), `${hunter}: unknown group ${about.group}`)
  assert.ok(Array.isArray(about.looksFor) && about.looksFor.length > 0, `${hunter}: looksFor`)
  for (const pattern of about.looksFor) {
    assert.ok(isText(pattern.label), `${hunter}: every pattern needs a label`)
    assert.ok(pattern.example === undefined || isText(pattern.example), `${hunter}: example must be text`)
    assert.deepEqual(Object.keys(pattern).filter(key => key !== 'label' && key !== 'example'), [], `${hunter}: pattern fields`)
  }
  return about.name
})
assert.equal(new Set(names).size, names.length, 'hunter names are unique')

// The issues board reads them all at once, in a fixed reading order: by group, the best known first.
const hunters = await readHunters()
assert.deepEqual(hunters.map(h => h.id).sort(), [...ALL_HUNTERS].sort())
assert.deepEqual(hunters.slice(0, 4).map(h => h.id), ['idor', 'missingauth', 'jwt', 'crosssite'])
const groupOrder = hunters.map(h => GROUPS.indexOf(h.group))
assert.deepEqual(groupOrder, [...groupOrder].sort((a, b) => a - b))
const nameOf = id => hunters.find(h => h.id === id).name
assert.equal(nameOf('sqli'), 'SQL and NoSQL injection')
assert.equal(nameOf('aifeatures'), 'Unsafe AI features')
assert.equal(nameOf('cicd'), 'Unsafe pipelines')
assert.equal(nameOf('crosssite'), 'Cross-site requests')
assert.equal(nameOf('crypto'), 'Weak cryptography')

console.log('hunter-about: ok')

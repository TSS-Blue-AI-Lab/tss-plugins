// plugins/secaudit/skills/issues/scripts/hunter-catalog.mjs
// The text the issues board shows people about each hunter: one about.json next to that hunter's
// SKILL.md. A hunter without readable text is a broken install, so it throws instead of hiding.
import { readFile } from 'node:fs/promises'

// Reading order on every page: by group, the best known first. The test compares it with ALL_HUNTERS.
const ORDER = [
  'idor', 'missingauth', 'jwt', 'crosssite',
  'sqli', 'rce', 'xss', 'ssti', 'graphql', 'xxe',
  'pathtraversal', 'fileupload', 'ssrf',
  'hardcodedsecrets', 'businesslogic', 'crypto', 'aifeatures', 'cicd',
]

async function readHunter(id) {
  try {
    const about = await readFile(new URL(`../../sast-hunter-${id}/about.json`, import.meta.url), 'utf8')
    return { id, ...JSON.parse(about) }
  } catch (err) {
    throw new Error(`cannot read the description of hunter ${id}: ${err.message}`, { cause: err })
  }
}

export const readHunters = () => Promise.all(ORDER.map(readHunter))

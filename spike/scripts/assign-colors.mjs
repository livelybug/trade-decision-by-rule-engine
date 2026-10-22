// Assigns every signal word of docs/FRD/sample-data/signal-type.yaml a display
// class (issue #39). color.yaml carries the human-owned rubric (class/color/
// note) plus the script-owned word lists; color.backup.json is the drift
// detector (#61 Task 2 / #58 Part 3): each run deep-compares the rubric against
// backup.rubric and the word lists against the signal union — any drift (a
// rubric edit, a word change, a missing or unparseable backup) discards the
// existing word lists and re-asks the LLM — the only LLM call site in the
// repo — for EVERY word from scratch; a clean run makes zero API calls. Run via
// `npm run gen:colors` (spike/) or `node scripts/assign-colors.mjs [sourceDir]`
// (repo root).
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isDeepStrictEqual, parseEnv } from 'node:util'
import { load } from 'js-yaml'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const SOURCE_DIR = join(scriptDir, '..', '..', 'docs', 'FRD', 'sample-data')

// Fail closed on unknown source keys, same style as gen-ui-schemas.mjs: a
// typo'd or new color.yaml field stops the run naming the class and the key —
// before any LLM call — instead of silently dropping it from the rubric.
const COLOR_KEYS = new Set(['class', 'color', 'words', 'note'])

function checkColorEntries(entries) {
  if (!Array.isArray(entries)) throw new Error('color.yaml must be a list of class entries')
  const classes = new Set()
  const wordClass = new Map()
  for (const entry of entries) {
    for (const key of Object.keys(entry)) {
      if (!COLOR_KEYS.has(key)) {
        throw new Error(`unknown key ${key} for color class ${entry.class}`)
      }
    }
    if (classes.has(entry.class)) throw new Error(`duplicate color class ${entry.class}`)
    classes.add(entry.class)
    for (const word of entry.words ?? []) {
      const other = wordClass.get(word)
      // A duplicate class was rejected above, so a word already mapped to this
      // class can only repeat inside this entry's own list (#72) — a
      // validation error, not a drift condition (CHECK 2 is set-equality).
      if (other === entry.class) {
        throw new Error(`duplicate word ${word} in color class ${entry.class}`)
      }
      if (other !== undefined) {
        throw new Error(`word ${word} appears under classes ${other} and ${entry.class}`)
      }
      wordClass.set(word, entry.class)
    }
  }
}

// Fail closed on malformed signal-type.yaml, mirroring gen-ui-schemas.mjs'
// checkSignalTypeKeys (plus type/signals shape): a missing, typo'd, or scalar
// signals key must stop the run naming the type — before any planning or
// write — instead of silently meaning "this type has no signals" and pruning
// every curated word from color.yaml (issue #51).
const SIGNAL_TYPE_KEYS = new Set(['type', 'signals', 'description'])

function checkSignalTypes(entries) {
  if (!Array.isArray(entries)) throw new Error('signal-type.yaml must be a list of type entries')
  for (const entry of entries) {
    for (const key of Object.keys(entry)) {
      if (!SIGNAL_TYPE_KEYS.has(key)) {
        throw new Error(`unknown key ${key} for signal type ${entry.type}`)
      }
    }
    if (entry.type === undefined) throw new Error('signal type entry is missing "type"')
    if (!Array.isArray(entry.signals)) {
      throw new Error(`signals for signal type ${entry.type} must be a list`)
    }
    if (entry.signals.some((word) => typeof word !== 'string')) {
      throw new Error(`signals for signal type ${entry.type} must contain only strings`)
    }
    // A word may repeat ACROSS types (NA under several — the first-seen union
    // exists for that), but twice inside one type's own list is a hand-edit
    // slip the union would silently dedupe, so it fails closed here instead.
    const seen = new Set()
    for (const word of entry.signals) {
      if (seen.has(word)) {
        throw new Error(`duplicate signal word ${word} for signal type ${entry.type}`)
      }
      seen.add(word)
    }
  }
}

// Compares the current words (first-seen union of every type's signals) with
// the word→class assignments in color.yaml: todo needs an LLM call, stale gets
// pruned.
export function planAssignment(signalTypes, colorEntries) {
  checkSignalTypes(signalTypes)
  checkColorEntries(colorEntries)
  const current = new Set()
  const words = []
  for (const { signals } of signalTypes) {
    for (const word of signals) {
      if (!current.has(word)) {
        current.add(word)
        words.push(word)
      }
    }
  }
  const assigned = {}
  for (const entry of colorEntries) {
    for (const word of entry.words ?? []) {
      if (assigned[word] === undefined) assigned[word] = entry.class
    }
  }
  return {
    words,
    assigned,
    todo: words.filter((word) => assigned[word] === undefined),
    stale: Object.keys(assigned).filter((word) => !current.has(word)),
  }
}

// The rubric is built from color.yaml's class/note lines, so adding a class or
// rewording a note there is all it takes to retune the LLM step. One prompt
// carries every unclassified word as a JSON array (issue #68); the model
// answers one JSON object mapping each word to its class.
const buildRubric = (entries, words) =>
  `把交易信号词归入恰好一个类别。\n\n类别（class: 判据）：\n${entries
    .map((entry) => `- ${entry.class}: ${entry.note}`)
    .join('\n')}\n\n信号词：${JSON.stringify(words)}\n\n只输出一个 JSON 对象（信号词→类别名），形如 {"信号词": "类别名"}：键与信号词完全一致，值只能取类别名（${entries
    .map((entry) => entry.class)
    .join('/')}），不要任何其他文字。`

// Classifies the plan's todo words in a single llm(rubric) call and returns
// the rewritten color.yaml entries plus the words/assignments that toBackup
// consumes downstream, along with the todoCount/staleCount counts for the
// caller's log line. Takes the plan its caller computed (validation already
// ran inside planAssignment). The prompt and raw answer are logged so a bad
// classification is auditable. Existing assignments are never re-asked, and a
// rejected answer throws here — before anything is written.
export async function assignColors(plan, colorEntries, llm) {
  const classes = new Set(colorEntries.map((entry) => entry.class))
  const answers = new Map()
  if (plan.todo.length > 0) {
    const rubric = buildRubric(colorEntries, plan.todo)
    console.log(`colors: llm prompt\n${rubric}`)
    const raw = String(await llm(rubric)).trim()
    console.log(`colors: llm answer\n${raw}`)
    let mapping
    try {
      mapping = JSON.parse(raw)
    } catch {
      mapping = null
    }
    if (mapping === null || typeof mapping !== 'object' || Array.isArray(mapping)) {
      throw new Error(`LLM did not answer with a JSON object (word→class): ${raw}`)
    }
    for (const [word, answer] of Object.entries(mapping)) {
      if (!plan.todo.includes(word)) {
        throw new Error(`LLM answered "${answer}" for word "${word}" — not a word it was asked`)
      }
      if (!classes.has(answer)) {
        throw new Error(`LLM answered "${answer}" for word "${word}" — not a class in color.yaml`)
      }
      answers.set(word, answer)
    }
    const missing = plan.todo.filter((word) => !answers.has(word))
    if (missing.length > 0) {
      throw new Error(`LLM gave no class for word "${missing[0]}"`)
    }
  }
  const current = new Set(plan.words)
  const entries = colorEntries.map((entry) => ({
    ...entry,
    words: [
      ...entry.words.filter((word) => current.has(word)),
      ...plan.todo.filter((word) => answers.get(word) === entry.class),
    ],
  }))
  const assignments = {}
  for (const word of plan.words) assignments[word] = answers.get(word) ?? plan.assigned[word]
  return {
    entries,
    words: plan.words,
    assignments,
    todoCount: plan.todo.length,
    staleCount: plan.stale.length,
  }
}

// Canonical color.yaml bytes: one node per class, keys class/color/note/words,
// flow-style word list, no blank lines between nodes, trailing newline. A word
// is quoted only if it contains a YAML-special character or leading/trailing
// space, so hand-drafted and scripted files are byte-identical.
const yamlWord = (word) =>
  /[,[\]{}#&*!|>'"%@]/.test(word) || word.trim() !== word ? JSON.stringify(word) : word

export function formatColorYaml(entries) {
  return (
    entries
      .map((entry) =>
        `- class: ${entry.class}\n  color: ${entry.color}\n  note: ${entry.note}\n  words: [${entry.words
          .map(yamlWord)
          .join(', ')}]`
      )
      .join('\n') + '\n'
  )
}

// The rubric mirror color.yaml contributes to the backup and to CHECK 1:
// node-for-node, same order, minus `words`.
const toRubric = (entries) =>
  entries.map(({ class: className, color, note }) => ({ class: className, color, note }))

// color.backup.json bytes: 2-space JSON + trailing newline, assignments keyed
// in the same first-seen word order as `words`.
export const toBackup = (words, assignments, entries) =>
  JSON.stringify(
    {
      rubric: toRubric(entries),
      words,
      assignments: Object.fromEntries(words.map((word) => [word, assignments[word]])),
    },
    null,
    2
  ) + '\n'

// OpenAI-compatible client (DeepSeek by default), provider swappable via
// LLM_BASE_URL / LLM_API_KEY / LLM_MODEL. The SDK is imported lazily inside
// the construction so the no-drift path never loads it.
async function makeLlm() {
  // spike/.env is the fallback source for the env knobs below — nothing else
  // loads that file, so without this the CLI only works after the shell
  // sources it. Values already in the real environment win over the file.
  const dotEnv = join(scriptDir, '..', '.env')
  if (existsSync(dotEnv)) {
    const file = parseEnv(readFileSync(dotEnv, 'utf8'))
    for (const key in file) {
      if (process.env[key] === undefined) process.env[key] = file[key]
    }
  }
  const apiKey = process.env.LLM_API_KEY ?? process.env.DEEPSEEK_API_KEY
  if (!apiKey) {
    throw new Error(
      "no LLM API key: set DEEPSEEK_API_KEY (or LLM_API_KEY), or hand-assign every word's class in color.yaml"
    )
  }
  const { default: OpenAI } = await import('openai')
  const client = new OpenAI({
    apiKey,
    baseURL: process.env.LLM_BASE_URL ?? 'https://api.deepseek.com',
  })
  const model = process.env.LLM_MODEL ?? 'deepseek-flash'
  return async (rubric) => {
    const completion = await client.chat.completions.create({
      model,
      temperature: 0,
      // One batched answer (a JSON object for every todo word) needs far more
      // room than the old single-class reply.
      max_tokens: 99024,
      messages: [{ role: 'user', content: rubric }],
    })
    return completion.choices[0].message.content
  }
}

// Drift detection (#61 Task 2 / #58 Part 3): the backup is read as data.
// CHECK 1 — color.yaml's rubric deep-equals backup.rubric (order included).
// CHECK 2 — color.yaml's words equal the deduplicated signal union, which is
// exactly a plan with nothing todo and nothing stale. A missing or unparseable
// backup is drift too; any drift triggers full regeneration.
function detectDrift(backupPath, plan, colorEntries) {
  const previous = existsSync(backupPath) ? readFileSync(backupPath, 'utf8') : null
  if (previous === null) return { drift: true, previous }
  let backup
  try {
    backup = JSON.parse(previous)
  } catch (error) {
    console.log(`colors: color.backup.json unparseable (${error.message}); regenerating`)
    return { drift: true, previous }
  }
  const wordsMatch = plan.todo.length === 0 && plan.stale.length === 0
  return {
    drift: !wordsMatch || !isDeepStrictEqual(backup?.rubric, toRubric(colorEntries)),
    previous,
  }
}

// Drift's input to assignColors: keep the words, forget every assignment, so
// the whole signal union is todo and each list is rebuilt from scratch.
const toRegeneratePlan = (plan) => ({ ...plan, assigned: {}, todo: plan.words, stale: [] })

export async function runAssignColors({ sourceDir = SOURCE_DIR, llm } = {}) {
  const signalTypes = load(readFileSync(join(sourceDir, 'signal-type.yaml'), 'utf8'))
  const colorEntries = load(readFileSync(join(sourceDir, 'color.yaml'), 'utf8'))
  const plan = planAssignment(signalTypes, colorEntries)
  const backupPath = join(sourceDir, 'color.backup.json')
  const { drift, previous } = detectDrift(backupPath, plan, colorEntries)
  // Only construct the real caller on drift: the both-checks-match path must
  // work (and stay offline) without any API key. Drift discards every existing
  // word list and re-asks the whole signal union from scratch.
  const caller = llm ?? (drift ? await makeLlm() : undefined)
  const { entries, words, assignments, todoCount, staleCount } = await assignColors(
    drift ? toRegeneratePlan(plan) : plan,
    drift ? colorEntries.map((entry) => ({ ...entry, words: [] })) : colorEntries,
    caller
  )
  const backup = toBackup(words, assignments, entries)
  writeFileSync(join(sourceDir, 'color.yaml'), formatColorYaml(entries))
  if (backup !== previous) writeFileSync(backupPath, backup)
  console.log(
    drift
      ? `colors: regenerated ${todoCount} word(s) under current rubric`
      : `colors: assigned ${todoCount} new word(s), pruned ${staleCount} stale word(s)`
  )
  console.log(
    previous === null
      ? 'colors: backup written'
      : backup !== previous
        ? 'colors: backup refreshed'
        : 'colors: backup current'
  )
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  // Optional CLI override — `node assign-colors.mjs [sourceDir]` — mirroring
  // gen-ui-schemas.mjs; default is the shipped sample data.
  await runAssignColors(process.argv[2] ? { sourceDir: resolve(process.argv[2]) } : {})
}

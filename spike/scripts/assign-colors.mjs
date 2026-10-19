// Assigns every signal word of docs/FRD/sample-data/signal-type.yaml a display
// class (issue #39). color.yaml carries the human-owned rubric (class/color/
// note) plus the script-owned word lists: words missing a class are classified
// by an LLM — the only LLM call site in the repo — existing assignments always
// carry over (never re-asked), and words no signal type uses anymore are
// pruned. The resulting {rubric, words, assignments} is cached in
// color.backup.json (rubric = color.yaml minus `words`), so regenerating
// without changes makes zero API calls, and any class/color/note/words edit
// refreshes the backup. Run via
// `npm run gen:colors` (spike/) or `node scripts/assign-colors.mjs [sourceDir]`
// (repo root).
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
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
      if (other !== undefined && other !== entry.class) {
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
// rewording a note there is all it takes to retune the LLM step.
const buildRubric = (entries, word) =>
  `把交易信号词归入恰好一个类别。\n\n类别（class: 判据）：\n${entries
    .map((entry) => `- ${entry.class}: ${entry.note}`)
    .join('\n')}\n\n信号词：${word}\n\n只回答类别名本身（${entries
    .map((entry) => entry.class)
    .join('/')}），不要任何其他文字。`

// Classifies the plan's todo words via llm(rubric, word) and returns the
// rewritten color.yaml entries plus the words/assignments that toBackup
// consumes downstream, along with the todoCount/staleCount counts for the
// caller's log line. Takes the plan its caller computed (validation already
// ran inside planAssignment). Existing assignments are never re-asked, and a
// rejected answer throws here — before anything is written.
export async function assignColors(plan, colorEntries, llm) {
  const classes = new Set(colorEntries.map((entry) => entry.class))
  const answers = new Map()
  for (const word of plan.todo) {
    const answer = String(await llm(buildRubric(colorEntries, word), word)).trim()
    if (!classes.has(answer)) {
      throw new Error(`LLM answered "${answer}" for word "${word}" — not a class in color.yaml`)
    }
    answers.set(word, answer)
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

// color.backup.json bytes: 2-space JSON + trailing newline, assignments keyed
// in the same first-seen word order as `words`. The rubric mirrors color.yaml
// node-for-node minus `words`, so a class/color/note edit marks the backup
// stale just like a word-list edit — and rubric-only edits still refresh it
// with zero API calls (no new words ⇒ no LLM).
export const toBackup = (words, assignments, entries) =>
  JSON.stringify(
    {
      rubric: entries.map(({ class: className, color, note }) => ({
        class: className,
        color,
        note,
      })),
      words,
      assignments: Object.fromEntries(words.map((word) => [word, assignments[word]])),
    },
    null,
    2
  ) + '\n'

// OpenAI-compatible client (DeepSeek by default), provider swappable via
// LLM_BASE_URL / LLM_API_KEY / LLM_MODEL. The SDK is imported lazily inside
// the construction so the nothing-to-do path never loads it.
async function makeLlm() {
  const apiKey = process.env.LLM_API_KEY ?? process.env.DEEPSEEK_API_KEY
  if (!apiKey) {
    throw new Error(
      'no LLM API key: set DEEPSEEK_API_KEY (or LLM_API_KEY), or hand-assign the new word(s) in color.yaml'
    )
  }
  const { default: OpenAI } = await import('openai')
  const client = new OpenAI({
    apiKey,
    baseURL: process.env.LLM_BASE_URL ?? 'https://api.deepseek.com',
  })
  const model = process.env.LLM_MODEL ?? 'deepseek-chat'
  return async (rubric) => {
    const completion = await client.chat.completions.create({
      model,
      temperature: 0,
      max_tokens: 32,
      messages: [{ role: 'user', content: rubric }],
    })
    return completion.choices[0].message.content
  }
}

export async function runAssignColors({ sourceDir = SOURCE_DIR, llm } = {}) {
  const signalTypes = load(readFileSync(join(sourceDir, 'signal-type.yaml'), 'utf8'))
  const colorEntries = load(readFileSync(join(sourceDir, 'color.yaml'), 'utf8'))
  const plan = planAssignment(signalTypes, colorEntries)
  // Only construct the real caller when there is something to ask: the
  // no-new-words path must work (and stay offline) without any API key.
  const caller = llm ?? (plan.todo.length > 0 ? await makeLlm() : undefined)
  const { entries, words, assignments, todoCount, staleCount } = await assignColors(
    plan,
    colorEntries,
    caller
  )
  const backupPath = join(sourceDir, 'color.backup.json')
  const previous = existsSync(backupPath) ? readFileSync(backupPath, 'utf8') : null
  const backup = toBackup(words, assignments, entries)
  writeFileSync(join(sourceDir, 'color.yaml'), formatColorYaml(entries))
  if (backup !== previous) writeFileSync(backupPath, backup)
  console.log(`colors: assigned ${todoCount} new word(s), pruned ${staleCount} stale word(s)`)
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

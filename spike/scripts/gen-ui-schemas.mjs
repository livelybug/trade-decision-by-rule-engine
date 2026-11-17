// Generates RJSF artifacts (schema.json / uiSchema.json / formData.json) from
// docs/FRD/sample-data/{indicator,signal-type}.yaml (issue #2), the
// engine-executable rules.json from rules.yaml bound via `rule: N` (issue
// #17), and signal-type.json mapping every word to its display class from
// color.yaml (issue #39). Fail-closed rule coverage check (issue #85): every
// word of the leaf types beneath a rule must be producible by it (NA exempt,
// #86). Run via `npm run gen:ui-schemas` (spike/) or
// `node spike/scripts/gen-ui-schemas.mjs [sourceDir] [outDir]` (repo root).
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { load } from 'js-yaml'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const SOURCE_DIR = join(scriptDir, '..', '..', 'docs', 'FRD', 'sample-data')
const OUT_DIR = join(scriptDir, '..', 'src', 'generated')

const ARRAY_LOCKED = { addable: false, orderable: false, removable: false }
const ID_HIDDEN = { 'ui:widget': 'hidden' }
// label: false hides the property key; only the value shows (RJSF uiSchema.md).
// classNames let App.css skin the semantic DOM without structural changes.
const NAME_LOCKED = {
  'ui:disabled': true,
  'ui:options': { label: false, classNames: 'ind-name' },
}
// t{type} scopes the value color rules: option values are enum indexes, whose
// meaning (红多/绿空/灰中性) differs per signal type.
const signalSelect = (type) => ({
  'ui:widget': 'select',
  'ui:options': { label: false, classNames: `sig t${type}` },
})

// Tuple element: signal enum carries the per-type Chinese signals; id/type/
// name are pinned by const so only signal is free input (type rides along so
// live form state converts to engine input, issue #39). Integrator rows
// (empty signal set, type 1) take no user input — their signal is derived
// from children, so no signal property is generated.
function indicatorSchema(row, signalsByType) {
  const signals = signalsByType.get(row.type)
  if (!signals) throw new Error(`unknown signal type ${row.type} for "${row.name}"`)
  const properties = {
    id: { type: 'integer', const: row.id },
    type: { type: 'integer', const: row.type },
    name: { type: 'string', const: row.name },
  }
  if (signals.length > 0) properties.signal = { type: 'string', enum: [...signals] }
  if (row.note) properties.note = { type: 'string' }
  if (row.children) {
    properties.children = {
      type: 'array',
      items: row.children.map((child) => indicatorSchema(child, signalsByType)),
    }
  }
  return { type: 'object', properties }
}

// id/type/name are script-owned; only signal is user input — none for
// integrator rows (empty signal set). type is hidden exactly like id.
function indicatorUiSchema(row, signalsByType) {
  const ui = { id: ID_HIDDEN, type: ID_HIDDEN, name: NAME_LOCKED }
  if (signalsByType.get(row.type).length > 0) ui.signal = signalSelect(row.type)
  if (row.children) {
    ui.children = {
      'ui:options': ARRAY_LOCKED,
      items: row.children.map((child) => indicatorUiSchema(child, signalsByType)),
    }
  }
  return ui
}

// Assigns every row (and child) its flat sequential id, from 0.
function withIds(rows, counter = { next: 0 }) {
  return rows.map((row) => {
    const item = { ...row, id: counter.next++ }
    if (row.children) item.children = withIds(row.children, counter)
    return item
  })
}

// formData carries the same id/type/name the schema pins by const; signal is
// left out so it starts empty (untouched).
function indicatorFormData(row) {
  const data = { id: row.id, type: row.type, name: row.name }
  if (row.note) data.note = row.note
  if (row.children) data.children = row.children.map(indicatorFormData)
  return data
}

// Fail closed on unknown source keys (issue #8): a new or typo'd YAML field
// stops the run naming the row and the key, instead of silently generating
// a form without that field. Same style as the "unknown signal type" error.
// `rule` (issue #17) binds an aggregate to a rules.yaml entry number.
const INDICATOR_KEYS = new Set(['name', 'type', 'note', 'children', 'rule'])
// description is a known ignore: source documents each type but generation
// does not consume it.
const SIGNAL_TYPE_KEYS = new Set(['type', 'signals', 'description'])

function checkIndicatorKeys(rows) {
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!INDICATOR_KEYS.has(key)) {
        throw new Error(`unknown key ${key} for indicator "${row.name}"`)
      }
    }
    if (row.children) {
      if (row.rule === undefined) {
        throw new Error(`aggregate indicator "${row.name}" is missing its rule binding`)
      }
      if (!Number.isInteger(row.rule)) {
        throw new Error(`rule binding of "${row.name}" must be an integer, got ${JSON.stringify(row.rule)}`)
      }
      checkIndicatorKeys(row.children)
    } else if (row.rule !== undefined) {
      throw new Error(`non-aggregate indicator "${row.name}" must not carry a rule binding`)
    }
  }
}

// The engine requires globally unique names (fact keys overwrite each other)
// without '.' (it would corrupt the interpolated JSON path).
function checkIndicatorNames(rows, seen = new Set()) {
  for (const row of rows) {
    if (typeof row.name !== 'string' || row.name === '') {
      throw new Error('indicator entry is missing "name"')
    }
    if (row.name.includes('.')) {
      throw new Error(`indicator name "${row.name}" must not contain '.'`)
    }
    if (seen.has(row.name)) throw new Error(`duplicate indicator name "${row.name}"`)
    seen.add(row.name)
    if (row.children) checkIndicatorNames(row.children, seen)
  }
}

function checkSignalTypeKeys(entries) {
  for (const entry of entries) {
    for (const key of Object.keys(entry)) {
      if (!SIGNAL_TYPE_KEYS.has(key)) {
        throw new Error(`unknown key ${key} for signal type ${entry.type}`)
      }
    }
  }
}

// color.yaml (issue #39) closed struct, same style. note is a known ignore:
// the rubric evidence for the LLM step, generation does not consume it.
const COLOR_KEYS = new Set(['class', 'color', 'words', 'note'])

function checkColorsKeys(entries) {
  for (const entry of entries) {
    for (const key of Object.keys(entry)) {
      if (!COLOR_KEYS.has(key)) {
        throw new Error(`unknown key ${key} for color class ${entry.class}`)
      }
    }
  }
}

// word→display class from color.yaml, fail-closed (issue #39): a class may
// appear once, a word may sit under exactly one class, every signal word must
// have a class, and no color.yaml word may go stale (no signal type uses it).
// The class set comes from color.yaml — never hardcoded.
function wordToClass(signalTypes, colors) {
  checkColorsKeys(colors)
  const seenClasses = new Set()
  const map = new Map()
  for (const entry of colors) {
    if (seenClasses.has(entry.class)) throw new Error(`duplicate color class ${entry.class}`)
    seenClasses.add(entry.class)
    for (const word of entry.words) {
      if (map.has(word)) {
        throw new Error(`word ${word} appears under classes ${map.get(word)} and ${entry.class}`)
      }
      map.set(word, entry.class)
    }
  }
  const used = new Set(signalTypes.flatMap((t) => t.signals))
  for (const word of used) {
    if (!map.has(word)) throw new Error(`signal word ${word} has no class in color.yaml`)
  }
  for (const word of map.keys()) {
    if (!used.has(word)) {
      throw new Error(`color.yaml word ${word} is stale (no signal type uses it)`)
    }
  }
  return map
}

// rules.yaml closed structs (ADR 0001): known keys only, at every level.
const RULE_KEYS = new Set(['rule', 'default', 'derive', 'decide'])
const CONDITION_KEYS = new Set(['signal', 'operator', 'value'])
const DECIDE_KEYS = new Set(['signal', 'when'])

function checkConditions(list, ruleNo, kind) {
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error(`${kind} of rule ${ruleNo} must be a non-empty list`)
  }
  for (const cond of list) {
    for (const key of Object.keys(cond)) {
      if (!CONDITION_KEYS.has(key)) {
        throw new Error(`unknown key ${key} in a ${kind} condition of rule ${ruleNo}`)
      }
    }
    for (const key of CONDITION_KEYS) {
      if (cond[key] === undefined) {
        throw new Error(`a ${kind} condition of rule ${ruleNo} is missing "${key}"`)
      }
    }
    if (typeof cond.signal !== 'string' || typeof cond.operator !== 'string' || typeof cond.value !== 'number') {
      throw new Error(`a ${kind} condition of rule ${ruleNo} needs string signal/operator and numeric value`)
    }
  }
}

function checkRulesKeys(entries) {
  const seen = new Set()
  for (const entry of entries) {
    if (entry === null || typeof entry !== 'object') {
      throw new Error('rules.yaml entries must be objects')
    }
    if (entry.rule === undefined) throw new Error('a rules.yaml entry is missing "rule"')
    if (!Number.isInteger(entry.rule)) {
      throw new Error(`rule number ${JSON.stringify(entry.rule)} must be an integer`)
    }
    if (seen.has(entry.rule)) throw new Error(`duplicate rule number ${entry.rule} in rules.yaml`)
    seen.add(entry.rule)
    for (const key of Object.keys(entry)) {
      if (!RULE_KEYS.has(key)) throw new Error(`unknown key ${key} for rule ${entry.rule}`)
    }
    if (typeof entry.default !== 'string') {
      throw new Error(`rule ${entry.rule} is missing a string "default"`)
    }
    const hasDerive = entry.derive !== undefined
    const hasDecide = entry.decide !== undefined
    if (hasDerive === hasDecide) {
      throw new Error(`rule ${entry.rule} must have exactly one of derive or decide`)
    }
    if (hasDerive) {
      checkConditions(entry.derive, entry.rule, 'derive')
    } else {
      const list = entry.decide
      if (!Array.isArray(list) || list.length === 0) {
        throw new Error(`decide of rule ${entry.rule} must be a non-empty list`)
      }
      for (const branch of list) {
        for (const key of Object.keys(branch)) {
          if (!DECIDE_KEYS.has(key)) {
            throw new Error(`unknown key ${key} in a decide branch of rule ${entry.rule}`)
          }
        }
        if (typeof branch.signal !== 'string') {
          throw new Error(`a decide branch of rule ${entry.rule} is missing "signal"`)
        }
        checkConditions(branch.when, entry.rule, 'when')
      }
    }
  }
}

// Allowed signal values for a rule = union of the signal-type.yaml sets of
// every LEAF type under the tally participants, recursing through
// sub-aggregates (ADR 0001: looked up by type, never by rule content — a
// sub-aggregate's unproduced leaf signals stay referenceable). For 顶层综合
// (`top`) the participants are all first-level rows, i.e. every leaf in the tree.
function leafTypeUnion(rows, signalsByType, union = new Set()) {
  for (const row of rows) {
    if (row.children) {
      leafTypeUnion(row.children, signalsByType, union)
    } else {
      const signals = signalsByType.get(row.type)
      if (!signals) throw new Error(`unknown signal type ${row.type} for "${row.name}"`)
      for (const signal of signals) union.add(signal)
    }
  }
  return union
}

function checkSignalIn(signal, allowed, where) {
  if (!allowed.has(signal)) {
    throw new Error(`signal ${signal} in ${where} is not in the allowed set ${[...allowed].join(', ')}`)
  }
}

// Coverage (#85): an aggregate is a word boundary — only what its rule can
// produce crosses it into any parent's tally (the engine counts producible
// sets, not leaf unions). Every word of the leaf types beneath a rule must
// therefore be producible (derive signals + default; decide signals +
// default at top), or it is silently swallowed and no ancestor can count it.
// NA is exempt: 不适用 is not a vote, NA-valued leaves will leave the facts
// tree (#86), so no node needs to produce it.
const NOT_A_VOTE = 'NA'

function checkCoverage(rows, rulesByNumber, signalsByType) {
  const missingWords = (required, producible) =>
    [...required].filter((word) => word !== NOT_A_VOTE && !producible.has(word))
  const checkRule = (row) => {
    if (!row.children) return
    const entry = rulesByNumber.get(row.rule)
    const missing = missingWords(
      leafTypeUnion(row.children, signalsByType),
      new Set([entry.default, ...entry.derive.map((c) => c.signal)])
    )
    if (missing.length > 0) {
      throw new Error(
        `rule ${row.rule} (indicator "${row.name}") cannot produce ${missing.join(', ')} (derive + default must cover every leaf word beneath)`
      )
    }
    for (const child of row.children) checkRule(child)
  }
  for (const row of rows) checkRule(row)
  const top = rulesByNumber.get(1)
  const missing = missingWords(
    leafTypeUnion(rows, signalsByType),
    new Set([top.default, ...top.decide.map((b) => b.signal)])
  )
  if (missing.length > 0) {
    throw new Error(
      `rule 1 (top) cannot produce ${missing.join(', ')} (decide + default must cover every leaf word in the tree)`
    )
  }
}
// The last indicator.yaml entry must be exactly `rule: 1` — the top binding
// (顶层综合固定绑定为 1 号). It is not a form row: it takes no id and never
// enters the RJSF artifacts.
function splitTopBinding(entries) {
  const ruleOnly = (e) =>
    e !== null && typeof e === 'object' && Object.keys(e).length === 1 && 'rule' in e
  if (!ruleOnly(entries[entries.length - 1])) {
    const stray = entries.findIndex(ruleOnly)
    throw new Error(
      stray >= 0
        ? 'top binding (`rule: 1`) must be the last indicator.yaml entry'
        : 'indicator.yaml is missing the top binding (`rule: 1`) as its last entry'
    )
  }
  const binding = entries[entries.length - 1].rule
  if (binding !== 1) throw new Error(`top binding must be rule 1, got ${binding}`)
  return entries.slice(0, -1)
}

// rules.json (issue #17): engine-executable rules assembled from the
// rules.yaml entries bound via indicator.yaml `rule: N`. Aggregates only —
// leaf indicators take user input and never appear. Same shape as the
// spike/src/engine sample rules (/indicators/top) minus signalKinds
// (per-indicator in the real environment) and priority (the engine's
// depth×100 / top 1 defaults already encode child-before-parent).
function ruleEntry(row, rulesByNumber, signalsByType) {
  const entry = rulesByNumber.get(row.rule)
  if (!entry) {
    throw new Error(`rule ${row.rule} referenced by indicator "${row.name}" is not defined in rules.yaml`)
  }
  if (!entry.derive) {
    throw new Error(`rule ${row.rule} referenced by aggregate "${row.name}" must use derive`)
  }
  const allowed = leafTypeUnion(row.children, signalsByType)
  checkSignalIn(entry.default, allowed, `rule ${row.rule} default (indicator "${row.name}")`)
  for (const cond of entry.derive) {
    checkSignalIn(cond.signal, allowed, `rule ${row.rule} derive (indicator "${row.name}")`)
  }
  const out = { name: row.name, default: entry.default }
  const subAggregates = row.children.filter((child) => child.children)
  if (subAggregates.length > 0) {
    out.indicators = subAggregates.map((child) => ruleEntry(child, rulesByNumber, signalsByType))
  }
  out.derive = entry.derive
  return out
}

function topEntry(rows, rulesByNumber, signalsByType) {
  const entry = rulesByNumber.get(1)
  if (!entry) throw new Error('rule 1 (top binding) is not defined in rules.yaml')
  if (!entry.decide) throw new Error('rule 1 (top binding) must use decide, not derive')
  const allowed = leafTypeUnion(rows, signalsByType)
  checkSignalIn(entry.default, allowed, 'rule 1 default (top)')
  for (const branch of entry.decide) {
    checkSignalIn(branch.signal, allowed, 'rule 1 decide (top)')
    for (const cond of branch.when) {
      checkSignalIn(cond.signal, allowed, 'rule 1 decide when (top)')
    }
  }
  return { default: entry.default, decide: entry.decide }
}

export function buildArtifacts(indicators, signalTypes, rules, colors) {
  if (!Array.isArray(rules)) throw new Error('rules.yaml must be a list of rule entries')
  if (!Array.isArray(colors)) throw new Error('color.yaml must be a list of class entries')
  const rows = splitTopBinding(indicators)
  checkIndicatorKeys(rows)
  checkIndicatorNames(rows)
  checkSignalTypeKeys(signalTypes)
  checkRulesKeys(rules)
  const signalsByType = new Map(signalTypes.map((t) => [t.type, t.signals]))
  const wordClasses = wordToClass(signalTypes, colors)
  const rulesByNumber = new Map(rules.map((entry) => [entry.rule, entry]))
  const top = topEntry(rows, rulesByNumber, signalsByType)
  const idRows = withIds(rows)
  // Assemble aggregates before the coverage check so the allowed-set errors
  // of ruleEntry stay primary over the coverage errors (#85).
  const aggregates = rows
    .filter((row) => row.children)
    .map((row) => ruleEntry(row, rulesByNumber, signalsByType))
  checkCoverage(rows, rulesByNumber, signalsByType)
  return {
    schema: {
      type: 'object',
      title: '交易信号录入',
      properties: {
        indicators: {
          type: 'array',
          items: idRows.map((row) => indicatorSchema(row, signalsByType)),
        },
      },
    },
    uiSchema: {
      indicators: {
        'ui:options': ARRAY_LOCKED,
        items: idRows.map((row) => indicatorUiSchema(row, signalsByType)),
      },
    },
    formData: { indicators: idRows.map(indicatorFormData) },
    rules: {
      indicators: aggregates,
      top,
    },
    // signal-type.json (issue #39): order-preserving over signal-type.yaml
    // with every word carrying its display class; description dropped.
    signalType: signalTypes.map((t) => ({
      type: t.type,
      signals: t.signals.map((word) => ({ word, class: wordClasses.get(word) })),
    })),
  }
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  // Optional CLI overrides — `node gen-ui-schemas.mjs [sourceDir] [outDir]` —
  // used by the e2e fixture sets (3/4-level nesting); defaults are the
  // shipped sample data and spike/src/generated.
  const sourceDir = process.argv[2] ? resolve(process.argv[2]) : SOURCE_DIR
  const outDir = process.argv[3] ? resolve(process.argv[3]) : OUT_DIR
  const indicators = load(readFileSync(join(sourceDir, 'indicator.yaml'), 'utf8'))
  const signalTypes = load(readFileSync(join(sourceDir, 'signal-type.yaml'), 'utf8'))
  const rules = load(readFileSync(join(sourceDir, 'rules.yaml'), 'utf8'))
  const colors = load(readFileSync(join(sourceDir, 'color.yaml'), 'utf8'))
  const artifacts = buildArtifacts(indicators, signalTypes, rules, colors)
  // Explicit map: signalType lands at signal-type.json to match engine-side
  // naming; the existing four keep their camelCase names.
  const FILE_NAMES = {
    schema: 'schema.json',
    uiSchema: 'uiSchema.json',
    formData: 'formData.json',
    rules: 'rules.json',
    signalType: 'signal-type.json',
  }
  // Remove only the artifacts this script owns so stale versions from a
  // previous run never survive; other files in outDir stay untouched.
  for (const file of Object.values(FILE_NAMES)) rmSync(join(outDir, file), { force: true })
  mkdirSync(outDir, { recursive: true })
  for (const [name, value] of Object.entries(artifacts)) {
    writeFileSync(join(outDir, FILE_NAMES[name]), JSON.stringify(value, null, 2) + '\n')
  }
  console.log(`wrote schema.json, uiSchema.json, formData.json, rules.json, signal-type.json to ${outDir}`)
}

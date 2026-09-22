// Generates RJSF artifacts (schema.json / uiSchema.json / formData.json)
// from docs/FRD/sample-data/{indicator,signal-type}.yaml. Issue #2.
// Run via `npm run gen:ui-schemas` (spike/) or
// `node spike/scripts/gen-ui-schemas.mjs` (repo root).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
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

// Tuple element: signal enum carries the per-type Chinese signals; id/name
// are pinned by const so only signal is free input. Integrator rows (empty
// signal set, type 1) take no user input — their signal is derived from
// children, so no signal property is generated.
function indicatorSchema(row, signalsByType) {
  const signals = signalsByType.get(row.type)
  if (!signals) throw new Error(`unknown signal type ${row.type} for "${row.name}"`)
  const properties = {
    id: { type: 'integer', const: row.id },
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

// id/name are script-owned; only signal is user input — none for integrator
// rows (empty signal set).
function indicatorUiSchema(row, signalsByType) {
  const ui = { id: ID_HIDDEN, name: NAME_LOCKED }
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

// formData carries the same id/name the schema pins by const; signal is left
// out so it starts empty (untouched).
function indicatorFormData(row) {
  const data = { id: row.id, name: row.name }
  if (row.note) data.note = row.note
  if (row.children) data.children = row.children.map(indicatorFormData)
  return data
}

// Fail closed on unknown source keys (issue #8): a new or typo'd YAML field
// stops the run naming the row and the key, instead of silently generating
// a form without that field. Same style as the "unknown signal type" error.
const INDICATOR_KEYS = new Set(['name', 'type', 'note', 'children'])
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
    if (row.children) checkIndicatorKeys(row.children)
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

export function buildArtifacts(indicators, signalTypes) {
  checkIndicatorKeys(indicators)
  checkSignalTypeKeys(signalTypes)
  const signalsByType = new Map(signalTypes.map((t) => [t.type, t.signals]))
  const rows = withIds(indicators)
  return {
    schema: {
      type: 'object',
      title: '交易信号录入',
      properties: {
        indicators: {
          type: 'array',
          items: rows.map((row) => indicatorSchema(row, signalsByType)),
        },
      },
    },
    uiSchema: {
      indicators: {
        'ui:options': ARRAY_LOCKED,
        items: rows.map((row) => indicatorUiSchema(row, signalsByType)),
      },
    },
    formData: { indicators: rows.map(indicatorFormData) },
  }
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  const indicators = load(readFileSync(join(SOURCE_DIR, 'indicator.yaml'), 'utf8'))
  const signalTypes = load(readFileSync(join(SOURCE_DIR, 'signal-type.yaml'), 'utf8'))
  const artifacts = buildArtifacts(indicators, signalTypes)
  mkdirSync(OUT_DIR, { recursive: true })
  for (const [name, value] of Object.entries(artifacts)) {
    writeFileSync(join(OUT_DIR, `${name}.json`), JSON.stringify(value, null, 2) + '\n')
  }
  console.log(`wrote schema.json, uiSchema.json, formData.json to ${OUT_DIR}`)
}

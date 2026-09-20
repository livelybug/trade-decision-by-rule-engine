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
const NAME_LOCKED = { 'ui:disabled': true }
const SIGNAL_SELECT = { 'ui:widget': 'select' }

// Tuple element: pure structure, enum carries the per-type Chinese signals.
function indicatorSchema(row, signalsByType) {
  const signals = signalsByType.get(row.type)
  if (!signals) throw new Error(`unknown signal type ${row.type} for "${row.name}"`)
  const properties = {
    id: { type: 'integer' },
    name: { type: 'string' },
    signal: { type: 'string', enum: [...signals] },
  }
  if (row.note) properties.note = { type: 'string' }
  if (row.children) {
    properties.children = {
      type: 'array',
      items: row.children.map((child) => indicatorSchema(child, signalsByType)),
    }
  }
  return { type: 'object', properties }
}

// id/name are script-owned; only signal is user input.
function indicatorUiSchema(row) {
  const ui = { id: ID_HIDDEN, name: NAME_LOCKED, signal: SIGNAL_SELECT }
  if (row.children) {
    ui.children = {
      'ui:options': ARRAY_LOCKED,
      items: row.children.map(indicatorUiSchema),
    }
  }
  return ui
}

// Every row carries a flat sequential id (from 0, children included) and its
// name from the YAML; signal is left out so it starts empty (untouched).
function buildFormData(indicators) {
  let nextId = 0
  const walk = (rows) =>
    rows.map((row) => {
      const data = { id: nextId++, name: row.name }
      if (row.note) data.note = row.note
      if (row.children) data.children = walk(row.children)
      return data
    })
  return { indicators: walk(indicators) }
}

export function buildArtifacts(indicators, signalTypes) {
  const signalsByType = new Map(signalTypes.map((t) => [t.type, t.signals]))
  return {
    schema: {
      type: 'object',
      title: '交易信号录入',
      properties: {
        indicators: {
          type: 'array',
          items: indicators.map((row) => indicatorSchema(row, signalsByType)),
        },
      },
    },
    uiSchema: {
      indicators: {
        'ui:options': ARRAY_LOCKED,
        items: indicators.map(indicatorUiSchema),
      },
    },
    formData: buildFormData(indicators),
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

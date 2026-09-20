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
const RADIO = { 'ui:widget': 'radio' }

// Tuple element: pure structure, enum carries the per-type Chinese signals.
function indicatorSchema(row, signalsByType) {
  const signals = signalsByType.get(row.type)
  if (!signals) throw new Error(`unknown signal type ${row.type} for "${row.name}"`)
  const properties = {
    id: { type: 'string' },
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

function indicatorUiSchema(row) {
  const ui = { signal: RADIO }
  if (row.children) {
    ui.children = {
      'ui:options': ARRAY_LOCKED,
      items: row.children.map(() => ({ signal: RADIO })),
    }
  }
  return ui
}

// All rows carry the shared initial signal NA.
function indicatorFormData(row, id) {
  const data = { id, name: row.name, signal: 'NA' }
  if (row.note) data.note = row.note
  if (row.children) {
    data.children = row.children.map((child, i) =>
      indicatorFormData(child, `${id}.${i + 1}`)
    )
  }
  return data
}

export function buildArtifacts(indicators, signalTypes) {
  const signalsByType = new Map(signalTypes.map((t) => [t.type, t.signals]))
  for (const { type, signals } of signalTypes) {
    if (!signals.includes('NA')) {
      throw new Error(`signal type ${type} lacks NA; initial value NA would be invalid`)
    }
  }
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
    formData: {
      indicators: indicators.map((row, i) => indicatorFormData(row, `${i + 1}`)),
    },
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
